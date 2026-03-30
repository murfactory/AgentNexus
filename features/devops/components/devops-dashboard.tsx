"use client";

import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Copy, FolderGit2, Loader2, CheckCircle2, RotateCw, ListTree, Search, ChevronDown, ChevronUp, Users, ArrowRight, ArrowLeft } from "lucide-react";
import { useSession, signIn } from "next-auth/react";
import { ADOWorkItem } from "@/shared/lib/services/azure-devops-service";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/components/ui/dialog";
import { WorkItemTree } from "./work-item-tree";
import { QueryTree, ADOQueryItem } from "./query-tree";
import { UserSelector } from "@/shared/components/user-selector";

import { Notification as StatusNotification } from "@/shared/components/ui/notification";

// Interfaces
interface Project {
    id: string;
    name: string;
}

interface ADONode {
    id: number;
    name: string;
    structureType: string;
    hasChildren: boolean;
    children?: ADONode[];
}


export function DevOpsDashboard() {
    const { data: session } = useSession();
    const [projects, setProjects] = useState<Project[]>([]);
    const [processes, setProcesses] = useState<{id: string, name: string}[]>([]);
    const [users, setUsers] = useState<{descriptor: string, displayName: string, mailAddress?: string}[]>([]);
    const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
    const [isUserListOpen, setIsUserListOpen] = useState(false);
    
    // Selection State
    const [sourceProject, setSourceProject] = useState<string>("");
    const [searchQuery, setSearchQuery] = useState("");
    
    // Target State
    const [targetMode, setTargetMode] = useState<"new" | "existing">("new");
    const [targetProject, setTargetProject] = useState<string>(""); // For existing
    const [newProjectName, setNewProjectName] = useState("");
    const [newProjectProcess, setNewProjectProcess] = useState("");
    
    const [workItems, setWorkItems] = useState<ADOWorkItem[]>([]);
    const [selectedItems, setSelectedItems] = useState<number[]>([]);
    
    const [queries, setQueries] = useState<ADOQueryItem[]>([]);
    const [selectedQueryPaths, setSelectedQueryPaths] = useState<string[]>([]);
    
    const [isLoading, setIsLoading] = useState(false);
    const [isCopying, setIsCopying] = useState(false);
    const [authError, setAuthError] = useState(false);
    const [copyResult, setCopyResult] = useState<{ count: number, projectName: string } | null>(null);
    const [notification, setNotification] = useState<{message: string, type: 'success' | 'error'} | null>(null);

    // Fetch projects and processes on load
    useEffect(() => {
        if (session) {
            // Fetch Projects
            fetch("/api/devops/projects")
                .then(async res => {
                    if (!res.ok) throw new Error("Failed to fetch projects");
                    const data = await res.json();
                    if (Array.isArray(data)) {
                        setProjects(data);
                        setAuthError(false);
                    }
                })
                .catch(err => {
                    console.error(err);
                    setAuthError(true);
                });

            // Fetch Processes
            fetch("/api/devops/processes")
                .then(res => res.json())
                .then(data => {
                    if (Array.isArray(data)) {
                        setProcesses(data);
                        // Try to find RSM Projects or Agile
                        const defaultProcess = data.find(p => p.name.includes("RSM Projects")) || data.find(p => p.name.includes("RSM")) || data.find(p => p.name === "Agile") || data[0];
                        if (defaultProcess) setNewProjectProcess(defaultProcess.id);
                    }
                })
                .catch(console.error);

            // Fetch Users
            fetch("/api/devops/users")
                .then(res => res.json())
                .then(data => {
                    if (Array.isArray(data)) {
                        setUsers(data);
                    }
                })
                .catch(console.error);
        }
    }, [session]);

    // State for structure preview
    const [sourceIterations, setSourceIterations] = useState<ADONode[]>([]);
    const [isSyncingStructure, setIsSyncingStructure] = useState(false);

    // Target Query Maintenance State
    const [targetQueries, setTargetQueries] = useState<ADOQueryItem[]>([]);
    const [selectedTargetQueryPaths, setSelectedTargetQueryPaths] = useState<string[]>([]);
    const [isLoadingTargetQueries, setIsLoadingTargetQueries] = useState(false);
    const [isDeletingQueries, setIsDeletingQueries] = useState(false);
    const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

    const handleFetchTargetQueries = async () => {
        if (!targetProject) return;
        setIsLoadingTargetQueries(true);
        try {
            const project = projects.find(p => p.id === targetProject);
            if (!project) return;
            const res = await fetch(`/api/devops/queries?projectName=${encodeURIComponent(project.name)}`);
            const data = await res.json();
            if (Array.isArray(data)) {
                setTargetQueries(data);
                // Auto-select none by default
                setSelectedTargetQueryPaths([]);
            }
        } catch (e) {
            console.error("Failed to load target queries", e);
        } finally {
            setIsLoadingTargetQueries(false);
        }
    };

    const handleDeleteTargetQueries = () => {
         if (selectedTargetQueryPaths.length === 0) return;
         setIsDeleteConfirmOpen(true);
    };

    const executeDeleteQueries = async () => {
         setIsDeletingQueries(true);
         setIsDeleteConfirmOpen(false); // Close dialog immediately or keep open? Better close and show spinner on button? Or just close.
         
         try {
             const project = projects.find(p => p.id === targetProject);
             if (!project) throw new Error("Project not found");

             // We need to map paths to IDs if possible, or pass paths.
             // Our API supports IDs or Paths. But usually ID is safer.
             // We need to find the IDs for the selected paths.
             const idsToDelete: string[] = [];
             
             // Helper to find ID by path
             const findIdByPath = (nodes: ADOQueryItem[], path: string): string | undefined => {
                 for (const node of nodes) {
                     if (node.path === path) return node.id;
                     if (node.children) {
                         const found = findIdByPath(node.children, path);
                         if (found) return found;
                     }
                 }
                 return undefined;
             };

             selectedTargetQueryPaths.forEach(path => {
                 const id = findIdByPath(targetQueries, path);
                 if (id) idsToDelete.push(id);
             });
             
             const res = await fetch("/api/devops/queries", {
                 method: "DELETE",
                 headers: { "Content-Type": "application/json" },
                 body: JSON.stringify({
                     projectId: project.name,
                     queryIds: idsToDelete
                 })
             });
             
             if(res.ok) {
                 const data = await res.json();
                 // Use custom notification or simple alert? The user disliked the confirm alert.
                 // We can use setNotification.
                 setNotification({ message: `Deleted ${data.count} queries successfully.`, type: "success" });
                 handleFetchTargetQueries(); // Reload
             } else {
                 throw new Error("Delete failed");
             }
         } catch (e) {
             console.error(e);
             setNotification({ message: "Failed to delete queries.", type: "error" });
         } finally {
             setIsDeletingQueries(false);
         }
    };

    useEffect(() => {
        if (sourceProject) {
            const project = projects.find(p => p.id === sourceProject);
            if(project) {
                // Fetch iterations for preview
                fetch(`/api/devops/structure?projectId=${project.name}`)
                    .then(res => res.json())
                    .then(data => setSourceIterations(data))
                    .catch(err => console.error("Failed to fetch iterations", err));
            }
        } else {
            setSourceIterations([]);
        }
    }, [sourceProject, projects]);

    const handleSyncIterations = async () => {
        if (!sourceProject || !targetProject) return;
        const sourceProj = projects.find(p => p.id === sourceProject);
        const targetProj = projects.find(p => p.id === targetProject);
        
        if (!sourceProj || !targetProj) return;

        setIsSyncingStructure(true);
        try {
            const res = await fetch("/api/devops/structure", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sourceProjectName: sourceProj.name,
                    targetProjectName: targetProj.name
                })
            });
            
            if (res.ok) {
                 const data = await res.json();
                 console.log("Sync Logs:", data.log);
                 const logSummary = data.log ? data.log.join("\n") : "Success";
                 // Show a more detailed alert or console log for the user
                 setNotification({ message: `Iterations synced! Check console for details.`, type: "success" });
                 alert("Sync Report:\n" + logSummary);
            } else {
                throw new Error("Sync failed");
            }
        } catch (e) {
            console.error(e);
            setNotification({ message: "Failed to sync iterations.", type: "error" });
        } finally {
            setIsSyncingStructure(false);
        }
    };

    const renderIterationTree = (nodes: ADONode[], depth = 0) => {
        return nodes.map(node => (
            <div key={node.id} style={{ marginLeft: depth * 12 }} className="text-sm text-slate-400 py-0.5 flex items-center gap-2">
                 <span className="text-slate-600">└</span> {node.name}
                 {node.children && <div>{renderIterationTree(node.children, depth + 1)}</div>}
            </div>
        ));
    };

    const handleFetchItems = async () => {
        if (!sourceProject) return;
        setIsLoading(true);
        try {
            // WIQL requires Project Name, not ID. Find the name.
            const project = projects.find(p => p.id === sourceProject);
            if (!project) return;
            
            const encodedName = encodeURIComponent(project.name);
            
            // Parallel fetch: Items and Queries
            const [itemsRes, queriesRes] = await Promise.all([
                fetch(`/api/devops/workitems?projectId=${encodedName}`),
                fetch(`/api/devops/queries?projectName=${encodedName}`)
            ]);
            
            const itemsData = await itemsRes.json();
            const queriesData = await queriesRes.json();
            
            if (Array.isArray(itemsData)) {
                setWorkItems(itemsData);
                setSelectedItems(itemsData.map(i => i.id)); // Auto-select all items
            }
            
            if (Array.isArray(queriesData)) {
                setQueries(queriesData);
                // Default select all queries
                const allPaths = getAllQueryPaths(queriesData);
                setSelectedQueryPaths(allPaths);
                setNotification({ message: "Operation completed successfully!", type: "success" });
            }
            
        } catch (e: any) {
            console.error(e);
            setNotification({ message: e.message || "An error occurred", type: "error" });
        } finally {
            setIsLoading(false);
        }
    };
    
    // Helper to get all paths recursively
    const getAllQueryPaths = (list: ADOQueryItem[]): string[] => {
        let paths: string[] = [];
        list.forEach(q => {
            paths.push(q.path);
            if (q.children) {
                paths = [...paths, ...getAllQueryPaths(q.children)];
            }
        });
        return paths;
    };

    // Helper for WIQL replacement
    const getWiqlWithReplacement = (wiql: string, sourceName: string, targetName: string) => {
        if (!wiql) return wiql;
        // Use word boundaries to prevent partial matches (e.g. replacing 'Test' in 'Testing')
        // We also need to escape the source name for regex
        const escapedSource = sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Check for boundary or specific delimiters if project name contains special chars where \b might fail?
        // Usually project names allow spaces, dashes, dots.
        // \b works for alphanumeric boundaries. 
        // If source is "Pro-Ject", \bPro-Ject\b matches.
        // If source is "Pro.Ject", \bPro\.Ject\b matches.
        
        // However, in WIQL paths: 'Project\Node'. 't' is word char, '\' is non-word. Boundary exists.
        // 'Project' at end of string. Boundary exists.
        const sourceRegex = new RegExp(`\\b${escapedSource}\\b`, 'gi');
        return wiql.replace(sourceRegex, targetName);
    };

    // Handlers for granular actions
    const handleAddUsers = async () => {
        if (!targetProject || selectedUsers.length === 0) return;
        setIsCopying(true);
        try {
             // Find project name from ID
             const project = projects.find(p => p.id === targetProject);
             if (!project) throw new Error("Target Project not found");

             const res = await fetch("/api/devops/users", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    projectName: project.name,
                    userDescriptors: selectedUsers
                })
            });
            
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "Failed to submit request");
            }

            setNotification({ message: "Users added successfully!", type: "success" });
            setSelectedUsers([]);
        } catch (e: any) {
            console.error(e);
            setNotification({ message: `Failed to add users: ${e.message}`, type: "error" });
        } finally {
            setIsCopying(false);
        }
    };

    const handleCopyQueries = async () => {
        if (!targetProject || selectedQueryPaths.length === 0) return;
        setIsCopying(true);
        setCopyResult(null);

        try {
             const project = projects.find(p => p.id === targetProject);
             if (!project) throw new Error("Target Project not found");

             // 1. Flatten the tree to find selected objects
             const flatQueries: ADOQueryItem[] = [];
             const visit = (nodes: ADOQueryItem[]) => {
                 for (const node of nodes) {
                     if (selectedQueryPaths.includes(node.path)) {
                         flatQueries.push(node);
                     }
                     if (node.children) visit(node.children);
                 }
             };
             visit(queries);
             
             console.log(`[DEBUG] Total Selected Paths: ${selectedQueryPaths.length}`);
             console.log(`[DEBUG] Flattened Queries to Copy: ${flatQueries.length}`);
             
             if (flatQueries.length === 0) {
                 console.warn("No queries found after flattening!");
                 setIsCopying(false);
                 return;
             }

             // 2. Sort by depth (folders first/parents first)
             // Depth is determined by number of slashes in path
             flatQueries.sort((a, b) => {
                 const depthA = (a.path.match(/\//g) || []).length;
                 const depthB = (b.path.match(/\//g) || []).length;
                 return depthA - depthB;
             });

             // 3. Batching
             const BATCH_SIZE = 25;
             let totalCreated = 0;
             let totalSkipped = 0;
             let totalFailed = 0;
             const totalBatches = Math.ceil(flatQueries.length / BATCH_SIZE);

             for (let i = 0; i < flatQueries.length; i += BATCH_SIZE) {
                 const batch = flatQueries.slice(i, i + BATCH_SIZE);
                 const batchNum = Math.floor(i / BATCH_SIZE) + 1;
                 
                 // Clean up batch for sending
                 const sourceProjectObj = projects.find(p => p.id === sourceProject);
                 
                 const queriesToSend = batch.map(q => ({
                     name: q.name,
                     // Use Names for WIQL replacement (regex expects names usually)
                     wiql: (q.wiql && sourceProjectObj && project) ? getWiqlWithReplacement(q.wiql, sourceProjectObj.name, project.name) : (q.wiql || ""),
                     path: q.path,
                     isFolder: q.isFolder
                 }));
                 
                 console.log(`[Batch ${batchNum}] Sending ${queriesToSend.length} queries...`);

                 const res = await fetch("/api/devops/queries", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        targetProjectId: project.name, // Use name
                        queries: queriesToSend
                    })
                });

                if (!res.ok) {
                    console.error(`Batch ${batchNum} failed with status ${res.status}`);
                    totalFailed += queriesToSend.length; // Assume all failed if batch request failed
                } else {
                    const data = await res.json();
                    console.log(`[Batch ${batchNum} Result] Created: ${data.count}, Skipped: ${data.skipped}, Failed: ${data.failed}`);
                    if (data.errors && data.errors.length > 0) {
                        console.error(`[Batch ${batchNum} Errors]:`, data.errors);
                    }
                    totalCreated += (data.count || 0);
                    totalSkipped += (data.skipped || 0);
                    totalFailed += (data.failed || 0);
                }
             }

             const totalProcessed = totalCreated + totalSkipped + totalFailed;
             
             // Construct detailed message
             let msg = `Synced ${totalProcessed}/${flatQueries.length} queries.`;
             msg += ` New: ${totalCreated}, Existing: ${totalSkipped}.`;
             if (totalFailed > 0) msg += ` Failed: ${totalFailed}.Check console.`;
             
             setNotification({ 
                 message: msg, 
                 type: totalFailed > 0 ? "error" : "success" 
             });
             
             // Refresh target to show new
             if (totalCreated > 0) {
                handleFetchTargetQueries();
             }
             
        } catch (e: any) {
            console.error(e);
            setNotification({ message: e.message || "Failed to copy queries", type: "error" });
        } finally {
            setIsCopying(false);
        }
    };

    const handleCopy = async () => {
        if (selectedItems.length === 0) return;
        
        // Validate Target
        let finalTargetId = targetProject;
        
        if (targetMode === "new") {
            if (!newProjectName || !newProjectProcess) return;
        } else {
             if (!targetProject) return;
        }

        setIsCopying(true);
        try {
            // Step 1: Create Project if needed
            if (targetMode === "new") {
                const createRes = await fetch("/api/devops/projects", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        name: newProjectName,
                        description: "Created via RSM Solution Nexus",
                        processId: newProjectProcess
                    })
                });
                
                if (!createRes.ok) {
                    const errData = await createRes.json();
                    throw new Error(errData.details || errData.error || "Failed to create project");
                }
                const newProject = await createRes.json();
                finalTargetId = newProject.id;
                
                // Refresh projects list
                setProjects(prev => [...prev, newProject]);
                
                // Add Users if selected
                if (selectedUsers.length > 0) {
                     await fetch("/api/devops/users", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            projectName: newProjectName,
                            userDescriptors: selectedUsers
                        })
                    });
                }

                // Step 1.5: Sync Iterations (CRITICAL: Before Work Items)
                // We sync from sourceProject to newProjectName
                const sourceProjForStructure = projects.find(p => p.id === sourceProject);
                if (sourceProjForStructure) {
                     console.log("Syncing project structure...");
                     await fetch("/api/devops/structure", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            sourceProjectName: sourceProjForStructure.name,
                            targetProjectName: newProjectName
                        })
                    });
                } else {
                    console.warn("Could not sync structure: Source project not found in list.");
                }
                
            // Step 2: Clone Items
            const itemsToCopy = workItems.filter(i => selectedItems.includes(i.id));
            const sourceProj = projects.find(p => p.id === sourceProject);
            const targetProj = targetMode === "new" 
                ? { name: newProjectName } // Optimistic
                : projects.find(p => p.id === targetProject);

            const res = await fetch("/api/devops/workitems", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sourceItems: itemsToCopy,
                    targetProjectId: finalTargetId,
                    sourceProjectName: sourceProj?.name,
                    targetProjectName: targetProj?.name
                })
            });
            const result = await res.json();
            
            if (result.success) {
                const targetName = targetMode === "new" ? newProjectName : projects.find(p => p.id === finalTargetId)?.name || "Target";
                setCopyResult({ count: result.count || result.results?.length || 0, projectName: targetName });

                 // Step 3: Clone Queries (After project structure sync from work items)
                 if (targetMode === "new" && selectedQueryPaths.length > 0) {
                    const flattenQueries = (list: ADOQueryItem[]): any[] => {
                        let res: any[] = [];
                        for(const q of list) {
                            if (selectedQueryPaths.includes(q.path)) {
                               let newWiql = q.wiql;
                               if (sourceProj && newProjectName && newWiql) {
                                   newWiql = getWiqlWithReplacement(newWiql, sourceProj.name, newProjectName);
                               }
                               res.push({
                                   name: q.name,
                                   wiql: newWiql,
                                   path: q.path.replace("Shared Queries", "").replace(/^\//, ""), 
                                   isFolder: q.isFolder
                               });
                            }
                            if(q.children) res = [...res, ...flattenQueries(q.children)];
                        }
                        return res;
                    };
   
                    const queriesToCreate = flattenQueries(queries);
                    
                    if (queriesToCreate.length > 0) {
                        await fetch("/api/devops/queries", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                targetProjectId: finalTargetId, // Use finalTargetId (newProject.id)
                                queries: queriesToCreate
                            })
                        });
                    }
                     }
               }
            }
        } catch (e) {
            console.error(e);
            alert("An error occurred during the operation. Check console for details.");
        } finally {
            setIsCopying(false);
        }
    };

    if (copyResult) {
        return (
            <Card className="bg-slate-900 border-white/10">
                <CardContent className="p-8 text-center">
                    <CheckCircle2 className="h-16 w-16 text-green-500 mx-auto mb-4" />
                    <h3 className="text-xl font-semibold text-white mb-2">Operation Complete!</h3>
                    <p className="text-slate-400 mb-6">Successfully cloned {copyResult.count} work items to <strong>{copyResult.projectName}</strong>.</p>
                    <Button onClick={() => { 
                        setCopyResult(null); 
                        setWorkItems([]); 
                        setNewProjectName("");
                        setSelectedUsers([]);
                        setSelectedQueryPaths([]);
                        setSelectedItems([]);
                        setSearchQuery("");
                    }} className="bg-cyan-600 hover:bg-cyan-700 text-white">Start Over</Button>
                </CardContent>
            </Card>
        )
    }

    if (!session || authError) {
         return (
             <Card className="bg-slate-900 border-white/10 text-slate-200">
                 <CardContent className="p-8 text-center">
                     <FolderGit2 className="h-12 w-12 text-slate-600 mx-auto mb-4" />
                     <h3 className="text-xl font-semibold text-white mb-2">Azure DevOps Access Required</h3>
                     <p className="text-slate-400 mb-6">
                        {authError ? "Your current session cannot access Azure DevOps." : "Connect to Azure DevOps to manage work items."}
                        <br/>Please sign in with your Microsoft Entra ID.
                     </p>
                     <Button onClick={() => signIn("microsoft-entra-id")} className="bg-blue-600 hover:bg-blue-700 text-white">
                         Connect via Microsoft Entra ID
                     </Button>
                 </CardContent>
             </Card>
         )
    }

    return (
        <Card className="bg-slate-900 border-white/10 text-slate-200 shadow-xl">
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <FolderGit2 className="h-5 w-5 text-blue-400" />
                    DevOps Project Setup
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-8">
                {/* Source Selection */}
                <div className="space-y-4">
                    <h4 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">1. Source</h4>
                    <div className="space-y-2">
                        <Label className="text-slate-300">Template Project</Label>
                        <Select value={sourceProject} onValueChange={(val) => {
                            setSourceProject(val);
                            setWorkItems([]);
                            setSelectedItems([]);
                            setQueries([]);
                            setSelectedQueryPaths([]);
                            setCopyResult(null);
                        }}>
                            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-100 h-10">
                                <SelectValue placeholder="Select Template..." />
                            </SelectTrigger>
                            <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
                                {projects.map(p => <SelectItem key={p.id} value={p.id} className="focus:bg-slate-700 focus:text-white cursor-pointer">{p.name}</SelectItem>)}
                            </SelectContent>
                        </Select>

                        {/* Iteration Preview */}
                        {sourceIterations.length > 0 && sourceIterations[0]?.children && (
                            <div className="mt-4 p-3 rounded bg-slate-950/50 border border-slate-800">
                                <div className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">Iterations in Source</div>
                                <ScrollArea className="h-[100px] pr-2">
                                     {renderIterationTree(sourceIterations[0].children)}
                                </ScrollArea>
                            </div>
                        )}
                    </div>
                </div>

                {/* Target Selection */}
                <div className="space-y-4">
                     <h4 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">2. Target</h4>
                     <Tabs value={targetMode} onValueChange={(v) => setTargetMode(v as any)} className="w-full">
                        <TabsList className="grid w-full grid-cols-2 bg-slate-800 text-slate-400 p-1">
                            <TabsTrigger 
                                value="new" 
                                className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white text-slate-400 hover:text-white transition-colors"
                            >
                                Create New Project
                            </TabsTrigger>
                            <TabsTrigger 
                                value="existing" 
                                className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white text-slate-400 hover:text-white transition-colors"
                            >
                                Use Existing Project
                            </TabsTrigger>
                        </TabsList>
                        <TabsContent value="new" className="space-y-4 mt-4 p-4 border border-slate-700 rounded-md bg-slate-800/50">
                            <div className="space-y-2">
                                <Label className="text-slate-300">New Project Name</Label>
                                <Input 
                                    value={newProjectName}
                                    onChange={(e) => setNewProjectName(e.target.value)}
                                    placeholder="e.g. Customer Implementation A"
                                    className={`bg-slate-800 border-slate-700 text-slate-100 ${newProjectName && !/^[a-zA-Z0-9_\s.\-]+$/.test(newProjectName) ? "border-red-500" : ""}`}
                                />
                                <p className="text-[10px] text-slate-500">
                                    Allowed: Letters, numbers, spaces, underscores, dashes. No special characters (e.g. +, /, :).
                                </p>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-slate-300">Process Template</Label>
                                <Select value={newProjectProcess} onValueChange={setNewProjectProcess}>
                                    <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-100">
                                        <SelectValue placeholder="Select Process..." />
                                    </SelectTrigger>
                                    <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
                                        {processes.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                {processes.length === 0 && <p className="text-[10px] text-red-400">No process templates found. API might be failing.</p>}
                            </div>
                            <div className="space-y-2">
                                <Label className="text-slate-300">Team Members (Optional)</Label>
                                <UserSelector 
                                    users={users} 
                                    selectedDescriptors={selectedUsers} 
                                    onSelectionChange={setSelectedUsers} 
                                />
                            </div>
                        </TabsContent>
                        <TabsContent value="existing" className="space-y-4 mt-4 p-4 border border-slate-700 rounded-md bg-slate-800/50">
                            <div className="space-y-2">
                                <Label className="text-slate-300">Select Target Project</Label>
                                 <Select value={targetProject} onValueChange={setTargetProject}>
                                    <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-100">
                                        <SelectValue placeholder="Select Project..." />
                                    </SelectTrigger>
                                    <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
                                        {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>

                                {sourceProject && targetProject && (
                                    <Button 
                                        variant="outline" 
                                        size="sm"
                                        onClick={handleSyncIterations}
                                        disabled={isSyncingStructure}
                                        className="w-full mt-2 border-dashed border-cyan-500/30 text-cyan-400 hover:bg-cyan-950 hover:text-cyan-300"
                                    >
                                        {isSyncingStructure ? (
                                            <>
                                                <RotateCw className="mr-2 h-3 w-3 animate-spin" />
                                                Syncing Structure...
                                            </>
                                        ) : (
                                            <>
                                                <ListTree className="mr-2 h-3 w-3" />
                                                Test: Sync Iterations Only (Delete Defaults)
                                            </>
                                        )}
                                    </Button>
                                )}
                            </div>
                            
                            {/* Granular Actions for Existing Projects */}
                            {targetProject && (
                                <div className="space-y-6 pt-4 border-t border-slate-700">
                                    {/* User Management Section */}
                                    <div className="space-y-2">
                                         <Label className="text-slate-300 flex items-center justify-between">
                                            <span>Target Team Members</span>
                                            <Button 
                                                size="sm" 
                                                className="bg-cyan-600 hover:bg-cyan-700 h-7 text-xs" 
                                                onClick={handleAddUsers}
                                                disabled={isCopying || selectedUsers.length === 0}
                                            >
                                                Add Selected Users Now
                                            </Button>
                                         </Label>
                                         <UserSelector 
                                            users={users} 
                                            selectedDescriptors={selectedUsers} 
                                            onSelectionChange={setSelectedUsers} 
                                         />
                                    </div>

                                    {/* Target Queries Maintenance (Cleanup) */}
                                    <div className="space-y-2 pt-4 border-t border-slate-700">
                                         <Label className="text-slate-300 flex items-center justify-between">
                                            <span>Target Project Queries ({getAllQueryPaths(targetQueries).length})</span>
                                            <div className="flex gap-2">
                                                 <Button 
                                                    size="sm" 
                                                    variant="secondary"
                                                    className="h-7 text-xs border border-slate-600" 
                                                    onClick={handleFetchTargetQueries}
                                                    disabled={isLoadingTargetQueries}
                                                >
                                                    {isLoadingTargetQueries ? "Loading..." : "Load Target Queries"}
                                                </Button>
                                                {targetQueries.length > 0 && (
                                                    <>
                                                        <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 h-7 text-xs" onClick={() => setSelectedTargetQueryPaths(getAllQueryPaths(targetQueries))}>All</Button>
                                                        <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 h-7 text-xs" onClick={() => setSelectedTargetQueryPaths([])}>None</Button>
                                                        <Button 
                                                            size="sm" 
                                                            variant="destructive" 
                                                            className="h-7 text-xs" 
                                                            onClick={handleDeleteTargetQueries}
                                                            disabled={isDeletingQueries || selectedTargetQueryPaths.length === 0}
                                                        >
                                                            Delete Selected ({selectedTargetQueryPaths.length})
                                                        </Button>
                                                    </>
                                                )}
                                            </div>
                                         </Label>
                                         {targetQueries.length > 0 && (
                                             <div className="border border-slate-700 rounded-md p-2 bg-slate-900/40">
                                                 <div className="text-xs text-slate-500 mb-1">Select queries to delete from Target:</div>
                                                 <ScrollArea className="h-[150px]">
                                                     <QueryTree 
                                                         queries={targetQueries} 
                                                         selectedPaths={selectedTargetQueryPaths} 
                                                         onSelectionChange={setSelectedTargetQueryPaths} 
                                                     />
                                                 </ScrollArea>
                                             </div>
                                         )}
                                    </div>

                                    {/* Queries Section for Granular Action */}
                                    {queries.length > 0 && (
                                        <div className="space-y-2">
                                             <Label className="text-slate-300 flex items-center justify-between">
                                                <span>Queries to Copy ({getAllQueryPaths(queries).length})</span>
                                                <div className="flex gap-2">
                                                    <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 h-7 text-xs" onClick={() => setSelectedQueryPaths(getAllQueryPaths(queries))}>Select All</Button>
                                                    <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 h-7 text-xs" onClick={() => setSelectedQueryPaths([])}>None</Button>
                                                    <Button 
                                                        size="sm" 
                                                        className="bg-purple-600 hover:bg-purple-700 h-7 text-xs ml-2" 
                                                        onClick={handleCopyQueries}
                                                        disabled={isCopying || selectedQueryPaths.length === 0}
                                                    >
                                                        Copy Now
                                                    </Button>
                                                </div>
                                             </Label>
                                             <div className="border border-slate-700 rounded-md p-2 bg-slate-900/40">
                                                 <QueryTree 
                                                    queries={queries}
                                                    selectedPaths={selectedQueryPaths}
                                                    onSelectionChange={setSelectedQueryPaths}
                                                 />
                                             </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </TabsContent>
                    </Tabs>
                </div>

                {/* Fetch Action - Moved here per user request */}
                {sourceProject && workItems.length === 0 && (
                    <div className="flex justify-center py-4 border-t border-b border-white/5 my-4">
                        <Button 
                            onClick={handleFetchItems} 
                            disabled={isLoading} 
                            variant="secondary" 
                            className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 h-10 transition-colors"
                        >
                            {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2"/> : <Copy className="h-4 w-4 mr-2"/>}
                            Fetch Template Items
                        </Button>
                    </div>
                )}

                {workItems.length > 0 && (
                    <div className="space-y-2">
                        <h4 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">3. Review Work Items</h4>
                        <div className="border border-white/10 rounded-lg bg-black/20 p-4">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-sm font-medium text-slate-300">Content Selection</span>
                                <div className="flex gap-2">
                                    <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs" onClick={() => setSelectedItems(workItems.map(i => i.id))}>Select All</Button>
                                    <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs" onClick={() => setSelectedItems([])}>None</Button>
                                </div>
                            </div>
                            <ScrollArea className="h-[400px] border border-slate-600 rounded-md p-2 bg-slate-800/20">
                                <div className="space-y-1">
                                    {workItems.length > 0 ? (
                                        <WorkItemTree 
                                            items={workItems} 
                                            selectedIds={selectedItems}
                                            onSelectionChange={setSelectedItems} 
                                        />
                                    ) : (
                                        <div className="text-center p-8 border border-dashed border-slate-700 rounded-md">
                                            <p className="text-slate-500">No items fetched yet. Select a template and click Fetch.</p>
                                        </div>
                                    )}
                                </div>
                            </ScrollArea>
                        </div>

                         {/* Queries Section */}
                         {queries.length > 0 && targetMode !== "existing" && (
                            <div className="space-y-2 mt-6">
                                <div className="flex items-center justify-between mb-2">
                                     <h4 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                        <Search className="h-4 w-4" />
                                        4. Select Queries ({selectedQueryPaths.length})
                                     </h4>
                                     <div className="flex gap-2">
                                        <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs" onClick={() => setSelectedQueryPaths(getAllQueryPaths(queries))}>Select All</Button>
                                        <Button size="sm" variant="secondary" className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs" onClick={() => setSelectedQueryPaths([])}>None</Button>
                                     </div>
                                </div>
                                <QueryTree 
                                    queries={queries}
                                    selectedPaths={selectedQueryPaths}
                                    onSelectionChange={setSelectedQueryPaths}
                                />
                            </div>
                         )}
                    </div>
                )}

                {notification && (
                    <StatusNotification 
                        message={notification.message} 
                        type={notification.type} 
                        onClose={() => setNotification(null)} 
                    />
                )}
            </CardContent>
            <CardFooter className="justify-end border-t border-white/10 pt-4 sticky bottom-0 bg-slate-900 z-10 gap-2">
                <Button 
                    variant="ghost" 
                    onClick={() => { 
                        setCopyResult(null); 
                        setWorkItems([]); 
                        setNewProjectName("");
                        setSelectedUsers([]);
                        setSelectedQueryPaths([]);
                        setSelectedItems([]);
                        setSearchQuery("");
                        setTargetMode("new");
                    }}
                    className="text-slate-400 hover:text-white"
                >
                    Reset Form
                </Button>
                <Button 
                    onClick={handleCopy} 
                    disabled={
                        isCopying || 
                        (targetMode === "new" ? (!newProjectName || !/^[a-zA-Z0-9_\s.\-]+$/.test(newProjectName) || !newProjectProcess) : !targetProject) || 
                        (targetMode === "existing" && selectedItems.length === 0)
                    }
                    className="bg-cyan-600 hover:bg-cyan-700 text-white w-full md:w-auto"
                >
                    {isCopying ? <Loader2 className="h-4 w-4 animate-spin mr-2"/> : <ArrowRight className="h-4 w-4 mr-2"/>}
                    {targetMode === "new" ? "Create Project" + (selectedItems.length > 0 ? " & Clone Items" : "") : "Clone Work Items"}
                </Button>
            </CardFooter>

            <Dialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
                <DialogContent className="bg-slate-900 border-slate-700 text-slate-100 sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Confirm Deletion</DialogTitle>
                        <DialogDescription className="text-slate-400">
                            Are you sure you want to delete <span className="text-slate-100 font-semibold">{selectedTargetQueryPaths.length}</span> queries from the target project?
                            <br/><br/>
                            <span className="text-red-400 font-bold">This action cannot be undone.</span>
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:justify-end">
                        <Button variant="ghost" onClick={() => setIsDeleteConfirmOpen(false)} className="text-slate-400 hover:text-white hover:bg-slate-800">
                            Cancel
                        </Button>
                        <Button 
                            variant="destructive" 
                            onClick={executeDeleteQueries}
                            className="bg-red-600 hover:bg-red-700 text-white"
                        >
                            {isDeletingQueries ? <Loader2 className="h-4 w-4 animate-spin mr-2"/> : null}
                            Yes, Delete Queries
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}

function getTypeColor(type: string) {
    switch (type) {
        case 'Epic': return 'bg-orange-500/20 text-orange-400';
        case 'Feature': return 'bg-purple-500/20 text-purple-400';
        case 'Task': return 'bg-yellow-500/20 text-yellow-400';
        case 'Bug': return 'bg-red-500/20 text-red-400';
        case 'User Story': return 'bg-blue-500/20 text-blue-400';
        default: return 'bg-slate-500/20 text-slate-400';
    }
}
