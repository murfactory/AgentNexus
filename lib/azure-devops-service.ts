import { Session } from "next-auth";

const ADO_API_VERSION = "7.1";

export interface ADOProject {
    id: string;
    name: string;
    description?: string;
    url: string;
}

export interface ADOWorkItem {
    id: number;
    fields: {
        "System.Title": string;
        "System.WorkItemType": string;
        "System.State": string;
        "System.Description"?: string;
        [key: string]: any;
    };
    url: string;
    relations?: {
        rel: string;
        url: string;
        attributes: { [key: string]: any };
    }[];
}

export interface ADONode {
    id: number;
    name: string;
    path: string; // e.g., \Project\Area\Node
    structureType: "area" | "iteration";
    hasChildren: boolean;
    children?: ADONode[];
}

export class AzureDevOpsService {
    private accessToken: string;
    private organization: string;

    constructor(token: string, organization: string) {
        this.accessToken = token;
        this.organization = organization;
    }

    private get baseUrl() {
        return `https://dev.azure.com/${this.organization}`;
    }

    private async fetch(endpoint: string, options: RequestInit = {}) {
        const url = `${this.baseUrl}/${endpoint}`;
        const headers = {
            "Authorization": `Bearer ${this.accessToken}`,
            "Content-Type": "application/json",
            ...options.headers
        };
        
        const res = await fetch(url, { ...options, headers });
        if (!res.ok) {
            const text = await res.text();
            throw new Error(`ADO API Error ${res.status}: ${text}`);
        }
        return res.json();
    }

    async getProjects(): Promise<ADOProject[]> {
        const data = await this.fetch(`_apis/projects?api-version=${ADO_API_VERSION}`);
        return data.value;
    }

    async getWorkItemsFromWeb(projectId: string): Promise<ADOWorkItem[]> {
        // WIQL to get all items in the project
        const wiql = {
            query: `SELECT [System.Id], [System.Title], [System.WorkItemType], [System.State] FROM WorkItems WHERE [System.TeamProject] = '${projectId}' AND [System.State] <> 'Removed' ORDER BY [System.Id]`
        };
        
        const result = await this.fetch(`${projectId}/_apis/wit/wiql?api-version=${ADO_API_VERSION}`, {
            method: "POST",
            body: JSON.stringify(wiql)
        });

        const workItems = result.workItems as { id: number, url: string }[];
        if (workItems.length === 0) return [];

        // Batch get details
        const ids = workItems.map(wi => wi.id).join(",");
        // Max batch size is usually 200, need to chunk if large
        const chunks = this.chunkArray(workItems.map(wi => wi.id), 200);
        let allItems: ADOWorkItem[] = [];

        for (const chunkIds of chunks) {
             const details = await this.fetch(`${projectId}/_apis/wit/workitems?ids=${chunkIds.join(",")}&api-version=${ADO_API_VERSION}&$expand=relations`);
             allItems = [...allItems, ...details.value];
        }

        return allItems;
    }

    async createWorkItem(projectId: string, type: string, fields: any, parentId?: number) {
        const patchDocument = Object.keys(fields).map(key => ({
            op: "add",
            path: `/fields/${key}`,
            value: fields[key]
        }));

        if (parentId) {
             patchDocument.push({
                op: "add",
                path: "/relations/-",
                value: {
                    rel: "System.LinkTypes.Hierarchy-Reverse",
                    url: `${this.baseUrl}/_apis/wit/workitems/${parentId}`
                }
            });
        }

        return this.fetch(`${projectId}/_apis/wit/workitems/$${type}?api-version=${ADO_API_VERSION}`, {
            method: "POST",
            headers: { "Content-Type": "application/json-patch+json" },
            body: JSON.stringify(patchDocument)
        });
    }

    async getUsers(): Promise<{ descriptor: string, displayName: string, mailAddress: string }[]> {
        // Using vssps.dev.azure.com for Graph
        // The base URL for Graph is different: https://vssps.dev.azure.com/{organization}/_apis/graph/users
        
        const graphUrl = `https://vssps.dev.azure.com/${this.organization}/_apis/graph/users?api-version=${ADO_API_VERSION}-preview.1`;
        
        const headers = {
            "Authorization": `Bearer ${this.accessToken}`,
            "Content-Type": "application/json"
        };
        
        const res = await fetch(graphUrl, { headers });
        if (!res.ok) {
            console.error("Failed to fetch users", await res.text());
            return [];
        }
        
        const data = await res.json();
        return data.value || [];
    }

    async getProjectGroups(projectId: string): Promise<{ descriptor: string, displayName: string }[]> {
        const project = await this.getProjectByName(projectId); // actually fetching via name works, but we also have ID.
        
        const descriptorUrl = `https://vssps.dev.azure.com/${this.organization}/_apis/graph/descriptors/${project.id}?api-version=${ADO_API_VERSION}-preview.1`;
         const headers = {
            "Authorization": `Bearer ${this.accessToken}`,
            "Content-Type": "application/json"
        };
        const descRes = await fetch(descriptorUrl, { headers });
        const descData = await descRes.json();
        const projectDescriptor = descData.value;
        
        const groupsUrl = `https://vssps.dev.azure.com/${this.organization}/_apis/graph/groups?scopeDescriptor=${projectDescriptor}&api-version=${ADO_API_VERSION}-preview.1`;
        const groupsRes = await fetch(groupsUrl, { headers });
        const groupsData = await groupsRes.json();
        
        return groupsData.value;
    }

    async addUserToGroup(userDescriptor: string, groupDescriptor: string) {
        // Correct URL structure: memberships/{subjectDescriptor}/{containerDescriptor}
        // Subject = User, Container = Group
        const url = `https://vssps.dev.azure.com/${this.organization}/_apis/graph/memberships/${userDescriptor}/${groupDescriptor}?api-version=${ADO_API_VERSION}-preview.1`;
         const headers = {
            "Authorization": `Bearer ${this.accessToken}`,
            "Content-Type": "application/json"
        };
        
        // method: PUT to add membership
        const res = await fetch(url, { method: "PUT", headers });
        if (!res.ok) {
            const errorText = await res.text();
            throw new Error(`Failed to add user to group: ${res.status} ${errorText}`);
        }
        return res.json();
    }

    async addUsersToProject(projectName: string, userDescriptors: string[]) {
        try {
            // 1. Get Project Groups
            const project = await this.fetch(`_apis/projects/${encodeURIComponent(projectName)}?api-version=${ADO_API_VERSION}`);
            
            // Get Project Descriptor
            const headers = {
                 "Authorization": `Bearer ${this.accessToken}`,
                 "Content-Type": "application/json"
            };
            
            // Get Project Descriptor
             const descUrl = `https://vssps.dev.azure.com/${this.organization}/_apis/graph/descriptors/${project.id}?api-version=${ADO_API_VERSION}-preview.1`;
             const descRes = await fetch(descUrl, { headers });
             const descData = await descRes.json();
             const projectDescriptor = descData.value;
             
             // 2. Find "Contributors" or "Mitwirkende" group
             // Retry logic for finding the group (sometimes takes a moment after project creation)
             const groupsUrl = `https://vssps.dev.azure.com/${this.organization}/_apis/graph/groups?scopeDescriptor=${projectDescriptor}&api-version=${ADO_API_VERSION}-preview.1`;
             let contributorsGroup: any = null;
             for(let i=0; i<3; i++) {
                 // Refresh groups
                 const groupsRes = await fetch(groupsUrl, { headers });
                 const groupsData = await groupsRes.json();
                 
                 console.log(`[Attempt ${i+1}] Project Groups Found:`, groupsData.value?.map((g: any) => g.displayName));

                 // Strict requirement: User wants to add to "[ProjectName] Team" (Default Team)
                 contributorsGroup = groupsData.value.find((g: any) => g.displayName === `${projectName} Team`);
                 
                 // Fallback only if strictly necessary or if we want to support "Contributors" as backup
                 if (!contributorsGroup) {
                     contributorsGroup = groupsData.value.find((g: any) => 
                        g.displayName.endsWith("Contributors") || 
                        g.displayName.endsWith("Mitwirkende")
                    );
                 }
                
                 if (contributorsGroup) break;
                 await new Promise(r => setTimeout(r, 1000)); // Wait 1s
             }

             if (!contributorsGroup) {
                 console.warn(`Could not find Default Team or Contributors group even after retries.`);
                 // Fallback: don't throw, just return false or warn? 
                 // User wants members added. Let's return details to UI via error if strict.
                 // But better to just log and try "Project Administrators" as last resort? No, too dangerous.
                 throw new Error(`Could not find team '${projectName} Team' or 'Contributors'.`); 
             }
             
             // 3. Add users
             for (const userDesc of userDescriptors) {
                 console.log(`Adding user ${userDesc} to group ${contributorsGroup.displayName}`);
                 await this.addUserToGroup(userDesc, contributorsGroup.descriptor);
             }
             
             return true;
        } catch (e) {
            console.error("Error adding users:", e);
            throw e;
        }
    }

    async getProcesses(): Promise<{ id: string, name: string }[]> {
        const data = await this.fetch(`_apis/process/processes?api-version=${ADO_API_VERSION}`);
        return data.value;
    }

    async getWorkItemsBatch(ids: number[]): Promise<ADOWorkItem[]> {
        if (ids.length === 0) return [];
        
        // Chunk IDs (max 200 per request)
        const chunks = [];
        for (let i = 0; i < ids.length; i += 200) {
            chunks.push(ids.slice(i, i + 200));
        }

        const results: ADOWorkItem[] = [];
        for (const chunk of chunks) {
            const body = {
                ids: chunk,
                fields: ["System.Id", "System.Title", "System.WorkItemType", "System.State", "System.AssignedTo", "System.Tags", "System.AreaPath", "System.IterationPath", "System.Description"]
            };
            
            // Add $expand=relations
            const response = await this.fetch(`_apis/wit/workitemsbatch?api-version=${ADO_API_VERSION}&$expand=relations`, {
                method: "POST",
                body: JSON.stringify(body)
            });
            
            results.push(...response.value);
        }
        
        return results;
    }

    async createProject(name: string, description: string, processId: string): Promise<ADOProject> {
        const body = {
            name: name,
            description: description,
            visibility: "private",
            capabilities: {
                versioncontrol: {
                    sourceControlType: "Git"
                },
                processTemplate: {
                    templateTypeId: processId
                }
            }
        };

        const operation = await this.fetch(`_apis/projects?api-version=${ADO_API_VERSION}`, {
            method: "POST",
            body: JSON.stringify(body)
        });

        // Simple polling for operation completion
        if (operation.id) {
            await this.waitForOperation(operation.id);
            // Fetch the project to return it
            return this.getProjectByName(name);
        }
        
        throw new Error("Failed to trigger project creation");
    }

    async getProjectByName(name: string): Promise<ADOProject> {
        const data = await this.fetch(`_apis/projects/${encodeURIComponent(name)}?api-version=${ADO_API_VERSION}`);
        return data;
    }

    private async waitForOperation(opId: string, retries = 20): Promise<void> {
        for (let i = 0; i < retries; i++) {
            const op = await this.fetch(`_apis/operations/${opId}?api-version=${ADO_API_VERSION}`);
            if (op.status === "succeeded") return;
            if (op.status === "failed" || op.status === "cancelled") throw new Error("Project creation failed");
            await new Promise(r => setTimeout(r, 1000)); // Wait 1s
        }
        throw new Error("Project creation timed out");
    }

    private chunkArray(myArray: any[], chunk_size: number) {
        const results = [];
        while (myArray.length) {
            results.push(myArray.splice(0, chunk_size));
        }
        return results;
    }

    async getQueries(projectName: string): Promise<any[]> {
        // Fetch Shared Queries with WIQL expansion
        const url = `_apis/wit/queries/Shared%20Queries?api-version=${ADO_API_VERSION}&$depth=2&$expand=wiql`;
        
        try {
             // We need to encode project name
             const data = await this.fetch(`${encodeURIComponent(projectName)}/${url}`);
             return data.children || [data];
        } catch (e) {
            console.error("Failed to fetch queries", e);
            return [];
        }
    }

    async createQuery(projectId: string, parentPath: string, name: string, wiql: string, isFolder: boolean = false): Promise<any> {
        const url = `${encodeURIComponent(projectId)}/_apis/wit/queries/${encodeURIComponent(parentPath)}?api-version=${ADO_API_VERSION}`;
        
        const body = {
            name: name,
            wiql: wiql,
            isFolder: isFolder
        };
        
        const res = await this.fetch(url, {
             method: "POST",
             body: JSON.stringify(body)
        });
        
        // Check for success immediately to log
        // Note: fetch wrapper might assume success or return data, but let's be sure
        if (res && res.id) {
             console.log(`Created query ${name} (ID: ${res.id})`);
        } else {
             console.warn(`Query creation might have failed or returned unexpected format for ${name}`, res);
        }

        return res;
    }
    async getClassificationNodes(projectName: string, type: "area" | "iteration", depth: number = 2): Promise<ADONode[]> {
        const url = `${encodeURIComponent(projectName)}/_apis/wit/classificationnodes/${type}?$depth=${depth}&api-version=${ADO_API_VERSION}`;
        try {
            const data = await this.fetch(url);
            return data.value ? [data] : (data.children || [data]);
        } catch (e) {
            console.warn(`Failed to fetch ${type} nodes for ${projectName}`, e);
            return [];
        }
    }

    async createClassificationNode(projectName: string, type: "area" | "iteration", parentPath: string, name: string): Promise<ADONode | null> {
        let urlPath = type === "area" ? "Areas" : "Iterations";
        
        // Handle logic where parentPath might be "ProjectName" (root) or "ProjectName\Child".
        // The API endpoint is already scoped to project, so providing nothing goes to root.
        // Providing "NodeName" goes to "Root\NodeName".
        
        // If parent path is strictly the project name, we treat it as root -> essentially no extra path component needed for POST to ".../classificationnodes/Iterations"
        // But if parent path has components, we need to append them.
        
        // Strip the ProjectName from the start of parentPath if it exists to get relative path
        const relativeParent = parentPath.replace(new RegExp(`^${projectName}`), "").replace(/^[\\\/]+/, "");
        
        if (relativeParent) {
             urlPath += "/" + relativeParent;
        }

        const url = `${encodeURIComponent(projectName)}/_apis/wit/classificationnodes/${urlPath}?api-version=${ADO_API_VERSION}`;
        
        try {
            const res = await this.fetch(url, {
                method: "POST",
                body: JSON.stringify({ name: name })
            });
            return res;
        } catch (e: any) {
            if (e.message && e.message.includes("409")) {
                // Node likely exists
                return null;
            }
            console.error(`Failed to create ${type} node ${name} at ${parentPath}`, e);
            return null;
        }
    }

    async syncProjectStructures(sourceProject: string, targetProject: string) {
        console.log(`Syncing structures from ${sourceProject} to ${targetProject}`);
        
        const syncTree = async (nodes: ADONode[], type: "area" | "iteration", targetParentPath: string) => {
            for (const node of nodes) {
                // Skip creating the root node itself, as it exists by default (Project Name)
                if (node.name === sourceProject) {
                    if (node.children) await syncTree(node.children, type, targetProject);
                    continue;
                }
                
                const nodeName = node.name;
                // Create this node in target
                await this.createClassificationNode(targetProject, type, targetParentPath, nodeName);
                
                // Recurse: The parent for children is now the node we just processed (or created)
                // New logic parent path: if targetParentPath was "TargetProject", new is "TargetProject/NodeName"
                // But wait, createClassificationNode expects parent path relative logic.
                // It's safer to pass the accumulated path.
                const nextParent = `${targetParentPath}/${nodeName}`;
                
                if (node.children) {
                    await syncTree(node.children, type, nextParent);
                }
            }
        };

        const sourceIterations = await this.getClassificationNodes(sourceProject, "iteration", 5);
        await syncTree(sourceIterations, "iteration", targetProject);
    }
}
