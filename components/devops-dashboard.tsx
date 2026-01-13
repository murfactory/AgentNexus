"use client";

import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, Copy, ArrowRight, FolderGit2, CheckCircle2, Search, ChevronDown, ChevronUp, Users, ArrowLeft } from "lucide-react";
import { useSession, signIn } from "next-auth/react";
import { ADOWorkItem } from "@/lib/azure-devops-service";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkItemTree } from "./work-item-tree";
import { QueryTree, ADOQueryItem } from "./query-tree";
import { UserSelector } from "@/components/user-selector";

import { Notification as StatusNotification } from "@/components/ui/notification";

interface Project {
    id: string;
    name: string;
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
        const sourceRegex = new RegExp(sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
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
        try {
             // Helper specific to this action scope
             const sourceProj = projects.find(p => p.id === sourceProject);
             const targetProj = projects.find(p => p.id === targetProject);
             
             const flattenQueries = (list: ADOQueryItem[]): any[] => {
                 let res: any[] = [];
                 // Find source project name to replace (from context or query API?)
                 // We have `projects` list and `targetProject` ID. We need source project name.
                 
                 for(const q of list) {
                     if (selectedQueryPaths.includes(q.path)) {
                        let newWiql = q.wiql;
                        if (sourceProj && targetProj && newWiql) {
                             newWiql = getWiqlWithReplacement(newWiql, sourceProj.name, targetProj.name);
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
             const res = await fetch("/api/devops/queries", {
                 method: "POST",
                 headers: { "Content-Type": "application/json" },
                 body: JSON.stringify({
                     targetProjectId: targetProject,
                     queries: queriesToCreate
                 })
             });
             
             if (!res.ok) {
                 const data = await res.json();
                 throw new Error(data.error || "Failed to submit request");
             }

             setNotification({ message: "Queries copied successfully!", type: "success" });
             setSelectedQueryPaths([]); 
        } catch (e: any) {
            console.error(e);
            setNotification({ message: `Failed to copy queries: ${e.message}`, type: "error" });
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
                        description: "Created via AL-Architect",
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

                                    {/* Queries Section for Granular Action */}
                                    {queries.length > 0 && (
                                        <div className="space-y-2">
                                             <Label className="text-slate-300 flex items-center justify-between">
                                                <span>Queries to Copy</span>
                                                <Button 
                                                    size="sm" 
                                                    className="bg-purple-600 hover:bg-purple-700 h-7 text-xs" 
                                                    onClick={handleCopyQueries}
                                                    disabled={isCopying || selectedQueryPaths.length === 0}
                                                >
                                                    Copy Selected Queries Now
                                                </Button>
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
                                    <Button size="sm" variant="ghost" className="text-slate-400 hover:text-white" onClick={() => setSelectedItems(workItems.map(i => i.id))}>Select All Items</Button>
                                    <Button size="sm" variant="ghost" className="text-slate-400 hover:text-white" onClick={() => setSelectedItems([])}>None</Button>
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
                                        <Button size="sm" variant="ghost" className="text-slate-400 hover:text-white" onClick={() => setSelectedQueryPaths(getAllQueryPaths(queries))}>Select All</Button>
                                        <Button size="sm" variant="ghost" className="text-slate-400 hover:text-white" onClick={() => setSelectedQueryPaths([])}>None</Button>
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
