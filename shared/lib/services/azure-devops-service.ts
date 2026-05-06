import { ADO_API_VERSION } from '@/shared/config/defaults';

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

        // Handle 204 No Content
        if (res.status === 204) {
            return null;
        }

        return res.json();
    }

    /**
     * Download a binary attachment (attachment URLs look like
     * https://dev.azure.com/{org}/_apis/wit/attachments/{guid}). Passes through
     * the same bearer token auth. Returns the raw bytes plus the server's
     * Content-Type so callers can classify image / pdf / docx / text.
     */
    async downloadBinary(absoluteUrl: string): Promise<{ buffer: Buffer; contentType: string }> {
        const res = await fetch(absoluteUrl, {
            headers: { "Authorization": `Bearer ${this.accessToken}` },
        });
        if (!res.ok) {
            throw new Error(`ADO attachment download failed ${res.status}: ${res.statusText}`);
        }
        const arrayBuffer = await res.arrayBuffer();
        return {
            buffer: Buffer.from(arrayBuffer),
            contentType: res.headers.get("content-type") || "application/octet-stream",
        };
    }

    async getProjects(): Promise<ADOProject[]> {
        const data = await this.fetch(`_apis/projects?api-version=${ADO_API_VERSION}`);
        return data.value;
    }

    async getWorkItemsFromWeb(projectId: string): Promise<ADOWorkItem[]> {
        const wiql = {
            query: `SELECT [System.Id], [System.Title], [System.WorkItemType], [System.State] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.State] <> 'Removed' ORDER BY [System.Id]`
        };
        
        const result = await this.fetch(`${projectId}/_apis/wit/wiql?api-version=${ADO_API_VERSION}`, {
            method: "POST",
            body: JSON.stringify(wiql)
        });

        const workItems = result.workItems as { id: number, url: string }[];
        if (workItems.length === 0) return [];

        // Batch get details (max 200 per request)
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

    /**
     * Find existing Test Case work items in `projectId` under `areaPath` whose
     * System.Title matches any of `titles`. Returns a Map<title, id>. Used for
     * idempotency — if a title already exists, we skip the create.
     *
     * Implementation note: WIQL "IN" clause is supported but each title must
     * be single-quote-escaped (DevOps quirk: SQL'-style escaping = double the
     * apostrophe). We chunk to 50 titles per query to keep WIQL under the
     * 32k char limit.
     */
    async findTestCaseIdsByTitles(
        projectId: string,
        areaPath: string,
        titles: string[],
    ): Promise<Map<string, number>> {
        const out = new Map<string, number>();
        if (titles.length === 0) return out;
        const chunks: string[][] = [];
        for (let i = 0; i < titles.length; i += 50) chunks.push(titles.slice(i, i + 50));

        for (const chunk of chunks) {
            const inList = chunk.map((t) => `'${t.replace(/'/g, "''")}'`).join(", ");
            const wiql = {
                query: `SELECT [System.Id], [System.Title] FROM WorkItems
                        WHERE [System.WorkItemType] = 'Test Case'
                          AND [System.AreaPath] UNDER '${areaPath.replace(/'/g, "''")}'
                          AND [System.Title] IN (${inList})`,
            };
            // URL-encode projectId so plain project names with spaces work
            // (e.g. "test jonas 7"). DevOps WIQL accepts both name and GUID;
            // GUIDs round-trip through encodeURIComponent unchanged.
            const projectSegment = encodeURIComponent(projectId);
            const queryRes = await this.fetch(
                `${projectSegment}/_apis/wit/wiql?api-version=${ADO_API_VERSION}`,
                { method: "POST", body: JSON.stringify(wiql) },
            ) as { workItems?: { id: number }[] };
            const ids = (queryRes.workItems ?? []).map((w) => w.id);
            if (ids.length === 0) continue;
            // Get titles back so we can map id → title
            const detail = await this.fetch(
                `${projectSegment}/_apis/wit/workitems?ids=${ids.join(",")}&fields=System.Id,System.Title&api-version=${ADO_API_VERSION}`,
            ) as { value: { id: number; fields: { "System.Title": string } }[] };
            for (const item of detail.value) {
                out.set(item.fields["System.Title"], item.id);
            }
        }
        return out;
    }

    async getUsers(): Promise<{ descriptor: string, displayName: string, mailAddress: string, origin?: string }[]> {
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

    private chunkArray<T>(array: T[], chunkSize: number): T[][] {
        const results: T[][] = [];
        for (let i = 0; i < array.length; i += chunkSize) {
            results.push(array.slice(i, i + chunkSize));
        }
        return results;
    }

    async getQueries(projectName: string): Promise<any[]> {
        // fetch with valid depth=2 first
        const depth = 2;
        const url = `_apis/wit/queries/Shared%20Queries?api-version=${ADO_API_VERSION}&$depth=${depth}&$expand=wiql`;
        
        try {
             // We need to encode project name
             console.log(`[getQueries] Fetching root queries for ${projectName}`);
             const data = await this.fetch(`${encodeURIComponent(projectName)}/${url}`);
             
             let rootChildren = data.children || [];
             if (!Array.isArray(rootChildren)) rootChildren = [];

             // Recursive expansion for deep folders
             // We start processing from the top. The API gives us 2 levels (0, 1, 2).
             // Leaf nodes at level 2 (relative to fetch) might have children not included.
             await this.expandQueryFolders(projectName, rootChildren);

             return rootChildren;
        } catch (e) {
            console.error("Failed to fetch queries", e);
            return [];
        }
    }

    // Helper to recursively ensure folders are expanded
    private async expandQueryFolders(projectName: string, nodes: any[]) {
        for (const node of nodes) {
            // If it is a folder and has children flag, but children array implies it might be truncated (or we want to be sure)
            // Actually, if depth=2, we get Root -> Level1 -> Level2.
            // Level2 nodes usually lack children in the response if they are folders.
            
            if (node.isFolder && node.hasChildren) {
                // If children are missing, we MUST fetch this folder
                if (!node.children) {
                    await this.fetchFolderChildren(projectName, node);
                } 
                
                // If we successfully got children (or already had them), recurse into them
                if (node.children && node.children.length > 0) {
                    await this.expandQueryFolders(projectName, node.children);
                }
            }
        }
    }

    private async fetchFolderChildren(projectName: string, node: any) {
        try {
            // Fetch this specific folder with depth 2
            const url = `${encodeURIComponent(projectName)}/_apis/wit/queries/${node.id}?api-version=${ADO_API_VERSION}&$depth=2&$expand=wiql`;
            const folderData = await this.fetch(url);
            
            if (folderData && folderData.children) {
                node.children = folderData.children;
            }
        } catch (e) {
            console.warn(`Failed to expand folder ${node.name}`, e);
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

    async deleteQuery(projectId: string, queryIdOrPath: string): Promise<boolean> {
        // DELETE https://dev.azure.com/{organization}/{project}/_apis/wit/queries/{query}?api-version=...
        const url = `${encodeURIComponent(projectId)}/_apis/wit/queries/${encodeURIComponent(queryIdOrPath)}?api-version=${ADO_API_VERSION}`;
        try {
            await this.fetch(url, { method: "DELETE" });
            return true;
        } catch (e: any) {
            console.error(`Failed to delete query ${queryIdOrPath}:`, e.message);
            return false;
        }
    }
    async getClassificationNodes(projectName: string, type: "area" | "iteration", depth: number = 2): Promise<ADONode[]> {
        const structureGroup = type === "area" ? "Areas" : "Iterations";
        const url = `${encodeURIComponent(projectName)}/_apis/wit/classificationnodes/${structureGroup}?$depth=${depth}&api-version=${ADO_API_VERSION}`;
        
        try {
            console.log(`[getClassificationNodes] Fetching ${url}`);
            const data = await this.fetch(url);
            
            // The API at .../classificationnodes/Iterations returns the ROOT node json object.
            // It does NOT return a { value: [] } wrapper like work items.
            // So we wrap the single root node in an array.
            return [data];
        } catch (e: any) {
             console.error(`[getClassificationNodes] Failed to fetch ${type} nodes for ${projectName}: ${e.message}`);
             // If we fail, returning empty array is safer than crashing, but the sync will do nothing.
             // We need to know WHY it failed.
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

    async deleteClassificationNode(projectName: string, type: "area" | "iteration", name: string): Promise<boolean> {
        const structureGroup = type === "area" ? "Areas" : "Iterations";
        // To delete a root child (e.g. "Iteration 1"), we need its generic path or specific URL.
        const url = `${encodeURIComponent(projectName)}/_apis/wit/classificationnodes/${structureGroup}/${encodeURIComponent(name)}?api-version=${ADO_API_VERSION}`;
        
        try {
            console.log(`[deleteClassificationNode] Deleting ${name} at ${url}`);
            await this.fetch(url, { method: "DELETE" });
            return true;
        } catch (e: any) {
            console.warn(`Failed to delete node ${name}: ${e.message}`);
            return false;
        }
    }

    async syncProjectStructures(sourceProject: string, targetProject: string): Promise<string[]> {
        const logs: string[] = [];
        const log = (msg: string, data?: any) => {
            console.log(`[syncProjectStructures] ${msg}`, data || "");
            logs.push(`${msg} ${data ? JSON.stringify(data).substring(0, 100) + "..." : ""}`);
        };

        log(`Syncing from '${sourceProject}' to '${targetProject}'`);
        
        // 1. Cleanup Default Iterations in Target
        try {
            log(`Fetching existing iterations in ${targetProject} for cleanup...`);
            const targetNodes = await this.getClassificationNodes(targetProject, "iteration", 1);
            
            if (targetNodes.length === 0) {
                 log(`WARNING: Could not fetch target nodes. Check if project '${targetProject}' exists and you have permissions.`);
            } else {
                log(`Fetched target nodes: ${targetNodes.length} roots.`);
                if(targetNodes.length > 0) log(`Root node name: ${targetNodes[0].name}, Children: ${targetNodes[0].children?.length}`);

                if (targetNodes.length > 0 && targetNodes[0].children) {
                    for (const child of targetNodes[0].children) {
                        log(`Checking existing node: ${child.name}`);
                        if (/^Iteration \d+$/i.test(child.name)) {
                            log(`Deleting default node: ${child.name}`);
                            const success = await this.deleteClassificationNode(targetProject, "iteration", child.name);
                            log(`Delete ${child.name}: ${success ? "SUCCESS" : "FAILED"}`);
                        }
                    }
                } else {
                    log(`No children found to clean up in target root '${targetNodes[0]?.name}'.`);
                }
            }
        } catch (error) {
            console.error("[syncProjectStructures] Error during cleanup phase:", error);
            log(`Error during cleanup: ${error}`);
        }

        // 2. Sync from Source
        const syncTree = async (nodes: ADONode[], type: "area" | "iteration", targetParentPath: string) => {
            if (!nodes) return;
            for (const node of nodes) {
                log(`Processing node: ${node.name} (Source Root: ${sourceProject})`);
                
                // Skip creating the root node itself
                if (node.name === sourceProject) {
                    log(`Skipping root node ${node.name}, recursing...`);
                    if (node.children) await syncTree(node.children, type, targetProject); // TargetParentPath stays targetProject for children of root?
                    // NOTE: If root is "SourceProject", children should go to "TargetProject/Child". 
                    continue;
                }
                
                const nodeName = node.name;
                log(`Creating node: ${nodeName} at ${targetParentPath}`);
                
                // Create this node in target
                const created = await this.createClassificationNode(targetProject, type, targetParentPath, nodeName);
                
                if (created) {
                    log(`Created ${nodeName} successfully.`);
                } else {
                    log(`Failed to create ${nodeName} (might exist).`);
                }
                
                // If creation failed (maybe exists), we still proceed to children using the path we Intended.
                const nextParent = `${targetParentPath}/${nodeName}`;
                
                if (node.children) {
                    await syncTree(node.children, type, nextParent);
                }
            }
        };

        try {
            log(`Fetching source iterations from '${sourceProject}'...`);
            const sourceIterations = await this.getClassificationNodes(sourceProject, "iteration", 10);
            
            if (sourceIterations.length === 0) {
                log(`ERROR: Could not fetch source nodes from '${sourceProject}'. Check permissions or project name.`);
                return logs;
            }

            log(`Fetched source nodes: ${sourceIterations.length}`);
            if(sourceIterations.length > 0) log(`Source Root: ${sourceIterations[0].name}, Children: ${sourceIterations[0].children?.length}`);

            await syncTree(sourceIterations, "iteration", targetProject);
            log("Sync completed.");
        } catch (e) {
            console.error("[syncProjectStructures] Error during sync phase:", e);
            log(`Error during sync: ${e}`);
            throw e;
        }
        return logs;
    }

    // ===== Work Item Detail Methods (for Feature DevOps Integration) =====

    async getWorkItemById(projectName: string, workItemId: number): Promise<ADOWorkItem> {
        const data = await this.fetch(
            `${encodeURIComponent(projectName)}/_apis/wit/workitems/${workItemId}?api-version=${ADO_API_VERSION}&$expand=relations`
        );
        return data;
    }

    async updateWorkItem(projectName: string, workItemId: number, fields: Record<string, any>): Promise<ADOWorkItem> {
        const patchDocument = Object.keys(fields).map(key => ({
            op: "replace",
            path: `/fields/${key}`,
            value: fields[key]
        }));

        return this.fetch(
            `${encodeURIComponent(projectName)}/_apis/wit/workitems/${workItemId}?api-version=${ADO_API_VERSION}`,
            {
                method: "PATCH",
                headers: { "Content-Type": "application/json-patch+json" },
                body: JSON.stringify(patchDocument)
            }
        );
    }

    async getWorkItemComments(projectName: string, workItemId: number): Promise<{ comments: { id: number; text: string; createdBy: { displayName: string }; createdDate: string }[]; totalCount: number }> {
        const data = await this.fetch(
            `${encodeURIComponent(projectName)}/_apis/wit/workitems/${workItemId}/comments?api-version=${ADO_API_VERSION}-preview.4&$top=50&order=desc`
        );
        return { comments: data.comments || [], totalCount: data.totalCount || 0 };
    }

    async addWorkItemComment(projectName: string, workItemId: number, text: string): Promise<any> {
        return this.fetch(
            `${encodeURIComponent(projectName)}/_apis/wit/workitems/${workItemId}/comments?api-version=${ADO_API_VERSION}-preview.4`,
            {
                method: "POST",
                body: JSON.stringify({ text })
            }
        );
    }

    // ===== Area / Iteration Listing + Work Item Linking (Document -> Work Items feature) =====

    /**
     * Returns all area paths of a project as flattened backslash-separated strings,
     * e.g. ["MyProject", "MyProject\\Team A", "MyProject\\Team A\\Sub"].
     */
    async listAreas(projectId: string): Promise<string[]> {
        const res = await this.fetch(
            `${encodeURIComponent(projectId)}/_apis/wit/classificationnodes/areas?$depth=5&api-version=${ADO_API_VERSION}`
        );
        const out: string[] = [];
        const walk = (node: any, prefix: string) => {
            if (!node) return;
            const path = prefix ? `${prefix}\\${node.name}` : node.name;
            out.push(path);
            (node.children ?? []).forEach((c: any) => walk(c, path));
        };
        walk(res, "");
        return out;
    }

    /**
     * Returns all iteration paths of a project as flattened backslash-separated strings.
     */
    async listIterations(projectId: string): Promise<string[]> {
        const res = await this.fetch(
            `${encodeURIComponent(projectId)}/_apis/wit/classificationnodes/iterations?$depth=5&api-version=${ADO_API_VERSION}`
        );
        const out: string[] = [];
        const walk = (node: any, prefix: string) => {
            if (!node) return;
            const path = prefix ? `${prefix}\\${node.name}` : node.name;
            out.push(path);
            (node.children ?? []).forEach((c: any) => walk(c, path));
        };
        walk(res, "");
        return out;
    }

    /**
     * Adds a relation (link) from sourceId to targetId using the given ADO relation type
     * (e.g. "System.LinkTypes.Hierarchy-Forward", "System.LinkTypes.Related").
     */
    async linkWorkItems(sourceId: number, targetId: number, relation: string, projectId?: string): Promise<any> {
        const patchDocument = [{
            op: "add",
            path: "/relations/-",
            value: {
                rel: relation,
                url: `${this.baseUrl}/_apis/wit/workItems/${targetId}`
            }
        }];

        const prefix = projectId ? `${encodeURIComponent(projectId)}/` : "";
        return this.fetch(
            `${prefix}_apis/wit/workitems/${sourceId}?api-version=${ADO_API_VERSION}`,
            {
                method: "PATCH",
                headers: { "Content-Type": "application/json-patch+json" },
                body: JSON.stringify(patchDocument)
            }
        );
    }
}
