"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { Switch } from "@/shared/components/ui/switch"; 
import { Label } from "@/shared/components/ui/label";
import { Upload, FileText, Trash2, Loader2, CheckCircle, XCircle, RefreshCw, Server, Search, MessageSquare, Send, Bot, Github, BrainCircuit, User, Sparkles, Copy, Check, ThumbsUp, ThumbsDown, Coins, Users, ScrollText } from "lucide-react";
import { TileGuard } from "@/shared/components/tile-guard";
import { Link } from "@/i18n/navigation";
import { usePageTitle } from "@/shared/components/page-title";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { CustomersOverview } from "@/features/knowledge/components/customer/CustomersOverview";

interface AvailableIndex {
    name: string;
    documentCount: number;
    isDefault: boolean;
    group: "global" | "customer" | "shared";
    label: string;
    customerSlug?: string;
    color?: string | null;
}

export default function KnowledgeBasePage() {
    usePageTitle("Knowledge Base");
    const [file, setFile] = useState<File | null>(null);
    const [githubUrl, setGithubUrl] = useState("");
    const [useDeepAnalysis, setUseDeepAnalysis] = useState(true);
    const [targetIndex, setTargetIndex] = useState("bc-expert-index");
    const [availableIndices, setAvailableIndices] = useState<AvailableIndex[]>([]);
    const [exploreIndex, setExploreIndex] = useState("bc-expert-index");
    const [loadingIndices, setLoadingIndices] = useState(true);
    const [customIndex, setCustomIndex] = useState("");
    
    // Derived state for effective target index
    const effectiveIndex = targetIndex === "create_new" ? customIndex : targetIndex;
    
    const [isUploading, setIsUploading] = useState(false);
    const [logs, setLogs] = useState<string[]>([]);
    const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
    const [existingFiles, setExistingFiles] = useState<{name: string, count: number, isArchive?: boolean}[]>([]);
    const [loadingFiles, setLoadingFiles] = useState(true);
    const [deletingFile, setDeletingFile] = useState<string | null>(null);

    // Dialog State
    const [fileToDelete, setFileToDelete] = useState<string | null>(null);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    
    // Logs Auto-scroll
    const logsEndRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (logsEndRef.current) {
            logsEndRef.current.scrollIntoView({ behavior: "smooth" });
        }
    }, [logs]);

    // Cost UI State
    const [dailyCost, setDailyCost] = useState<{totalTokens: number, date: string} | null>(null);

    const fetchCost = async () => {
        try {
            const res = await fetch("/api/knowledge-base?mode=usage");
            const data = await res.json();
            setDailyCost(data);
        } catch (e) { console.error("Cost fetch failed", e); }
    };

    useEffect(() => {
        fetchCost();
    }, []);

    // Chat State
    const [messages, setMessages] = useState<{role: 'user'|'assistant', content: string, interactionId?: string, feedback?: 'thumbs_up'|'thumbs_down'}[]>([]);
    const [isChatting, setIsChatting] = useState(false);
    const [question, setQuestion] = useState("");
    const [sourceFilter, setSourceFilter] = useState<string>("all");
    const [thinkingLevel, setThinkingLevel] = useState<"low" | "medium" | "high">("medium");
    
    // Auto-scroll State
    const [tab, setTab] = useState("customers");
    const scrollRef = useRef<HTMLDivElement>(null);
    const [shouldAutoScroll, setShouldAutoScroll] = useState(true);

    const scrollToBottom = () => {
        if (scrollRef.current) {
            scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
        }
    };

    useEffect(() => {
        if (shouldAutoScroll) {
            scrollToBottom();
        }
    }, [messages, shouldAutoScroll]);

    const handleScroll = () => {
        if (scrollRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
            const isAtBottom = scrollHeight - scrollTop - clientHeight < 100;
            setShouldAutoScroll(isAtBottom);
        }
    };
    useEffect(() => {
        fetchIndices();
    }, []);

    useEffect(() => {
        if (exploreIndex) fetchFiles(exploreIndex);
    }, [exploreIndex]);

    const fetchIndices = async () => {
        try {
            setLoadingIndices(true);
            const res = await fetch("/api/knowledge-base?mode=indices");
            const data = await res.json();
            if (data.indices) {
                setAvailableIndices(data.indices);
                const def = data.indices.find((i: any) => i.isDefault);
                if (def && !exploreIndex) {
                    setTargetIndex(def.name);
                    setExploreIndex(def.name);
                } else if (data.indices.length > 0 && !exploreIndex) {
                    setTargetIndex(data.indices[0].name);
                    setExploreIndex(data.indices[0].name);
                }
            }
        } catch (e) {
            console.error("Failed to fetch indices", e);
        } finally {
            setLoadingIndices(false);
        }
    };

    const fetchFiles = async (indexName: string = exploreIndex) => {
        setLoadingFiles(true);
        try {
            const res = await fetch(`/api/knowledge-base?indexName=${indexName}`);
            const data = await res.json();
            if (data.files) {
                // Grouping Logic for ZIP Archives
                const groups = new Map<string, number>();
                const isArchive = new Set<string>();

                data.files.forEach((f: any) => {
                    // Check if file belongs to a ZIP (e.g., "MyApp.zip/src/code.al")
                    const parts = f.name.split('/');
                    if (parts.length > 1 && parts[0].toLowerCase().endsWith('.zip')) {
                        const zipName = parts[0];
                        groups.set(zipName, (groups.get(zipName) || 0) + f.count);
                        isArchive.add(zipName);
                    } else {
                        groups.set(f.name, f.count);
                    }
                });

                const consolidated = Array.from(groups.entries()).map(([name, count]) => ({
                    name,
                    count,
                    isArchive: isArchive.has(name)
                }));
                
                setExistingFiles(consolidated);
            } else {
                setExistingFiles([]);
            }
        } catch (e) {
            console.error("Failed to fetch files", e);
        } finally {
            setLoadingFiles(false);
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
            setStatus("idle");
            setLogs([]);
        }
    };

    const addLog = (msg: string) => setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);

    const handleStream = async (res: Response) => {
        const reader = res.body?.getReader();
        const decoder = new TextDecoder();

        if (!reader) throw new Error("No response body");

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            const chunk = decoder.decode(value);
            const lines = chunk.split("\n\n");
            
            for (const line of lines) {
                if (line.startsWith("data: ")) {
                    const data = JSON.parse(line.replace("data: ", ""));
                    if (data.log) addLog(data.log);
                    if (data.status === "success") {
                        setStatus("success");
                    }
                    if (data.status === "error") throw new Error(data.message || "Unknown error");
                }
            }
        }
    };

    const handleCreate = async () => {
        if (!customIndex) return;
        setIsUploading(true);
        setLogs([]);
        addLog(`Initializing new index: ${customIndex}...`);
        setStatus("idle");

        try {
            const formData = new FormData();
            formData.append("targetIndex", customIndex);
            formData.append("action", "create_index");

            const res = await fetch("/api/knowledge-base", {
                method: "POST",
                body: formData
            });

            await handleStream(res);
            
             // Refresh indices and select the new one
             await fetchIndices();
             setTargetIndex(customIndex);
             setExploreIndex(customIndex);
             setCustomIndex("");

        } catch (e) {
            console.error("Create failed", e);
            setStatus("error");
            addLog("Error: Creation failed.");
        } finally {
            setIsUploading(false);
        }
    };

    const handleUpload = async () => {
        if (!file && !githubUrl) return;
        setIsUploading(true);
        setLogs([]);
        addLog(`Starting processing for target: ${effectiveIndex}...`);
        setStatus("idle");

        try {
            let body;
            let headers = {};

            if (file) {
                 const formData = new FormData();
                 formData.append("file", file);
                 formData.append("useSemanticAnalysis", useDeepAnalysis.toString());
                 formData.append("targetIndex", effectiveIndex);
                 body = formData;
            } else if (githubUrl) {
                // Use JSON for GitHub URL to avoid Multipart parsing issues
                body = JSON.stringify({
                    githubUrl,
                    useSemanticAnalysis: useDeepAnalysis,
                    targetIndex: effectiveIndex
                });
                headers = { "Content-Type": "application/json" };
            }

            const res = await fetch("/api/knowledge-base", {
                method: "POST",
                headers,
                body
            });

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(errData.error || `Server Error: ${res.statusText}`);
            }

            await handleStream(res);

            // POST-STREAM CLEANUP
            if (status !== 'error') {
                 setFile(null);
                 setGithubUrl("");
                 await fetchCost(); // Refresh cost
                 
                 if (targetIndex === "create_new") {
                     await fetchIndices();
                     setTargetIndex(effectiveIndex);
                     setExploreIndex(effectiveIndex);
                 } else {
                     fetchFiles(effectiveIndex);
                     fetchIndices();
                 }
            }
            // Return early to skip the old stream logic below
            // Old stream logic removed (refactored to handleStream)
        } catch (e: any) {
            console.error(e);
            addLog(`Error: ${e.message}`);
            setStatus("error");
        } finally {
            setIsUploading(false);
            // Immediate fetch for good measure (might be too fast, hence the timeout above)
            fetchFiles();
        }
    };

    const handleFeedback = async (index: number, type: 'thumbs_up' | 'thumbs_down') => {
        const msg = messages[index];
        if (!msg.interactionId) return;

        // Optimistic UI Update
        setMessages(prev => {
            const newMsgs = [...prev];
            newMsgs[index] = { ...newMsgs[index], feedback: type };
            return newMsgs;
        });

        try {
            await fetch('/api/feedback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ interactionId: msg.interactionId, feedback: type })
            });
        } catch (e) {
            console.error("Feedback failed", e);
        }
    };

    const confirmDelete = async () => {
        if (!fileToDelete) return;
        
        const filename = fileToDelete;
        setIsDeleteDialogOpen(false); // Close dialog immediately
        
        // Optimistic update
        setExistingFiles(prev => prev.filter(f => f.name !== filename));
        
        try {
            const res = await fetch(`/api/knowledge-base?filename=${encodeURIComponent(filename)}&indexName=${exploreIndex}`, {
                method: "DELETE"
            });
            
            if (!res.ok) {
                // Revert on failure
                console.error("Delete failed");
                alert("Failed to delete file.");
                fetchFiles(exploreIndex);
            } else {
                // Success: Do nothing. Trust the optimistic update.
                // The index might take seconds to update, so fetching now would likely bring the file back.
                setTimeout(() => {
                    fetchFiles(exploreIndex);
                    fetchIndices();
                }, 4000);
            }
        } catch (e) {
            console.error(e);
            alert("Error deleting file.");
            fetchFiles(exploreIndex); // Revert
        } finally {
            setDeletingFile(null);
            setFileToDelete(null);
        }
    };

    const handleDeleteClick = (filename: string) => {
        setFileToDelete(filename);
        setIsDeleteDialogOpen(true);
    };

    const handleUserSubmit = async (e: React.FormEvent) => {
        setShouldAutoScroll(true);
        await handleAsk(e);
    };

    const handleAsk = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!question.trim()) return;

        const userMsg = question;
        setMessages(prev => [...prev, { role: "user", content: userMsg }]);
        setQuestion("");
        setIsChatting(true);
        setShouldAutoScroll(true);

        try {
            const res = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ 
                    messages: [...messages, { role: "user", content: userMsg }],
                    deepResearch: useDeepAnalysis,
                    sourceFilter: sourceFilter !== "all" ? sourceFilter : undefined,
                    thinkingLevel: thinkingLevel
                })
            });

            const interactionId = res.headers.get("X-Interaction-ID") || undefined;
            if (!res.body) throw new Error("No response body");

            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let assistantMsg = "";
            
            setMessages(prev => [...prev, { role: "assistant", content: "", interactionId }]);

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                const chunk = decoder.decode(value);
                assistantMsg += chunk;
                
                setMessages(prev => {
                    const newHistory = [...prev];
                    newHistory[newHistory.length - 1] = { role: "assistant", content: assistantMsg };
                    return newHistory;
                });
            }

        } catch (error) {
            console.error(error);
            setMessages(prev => [...prev, { role: "assistant", content: "Error: Could not retrieve answer." }]);
        } finally {
            setIsChatting(false);
        }
    };

    useEffect(() => {
        fetchFiles();
    }, []);

    return (
        <TileGuard tileKey="knowledge">
        <div className="text-slate-100 p-4 md:p-8 transition-all duration-500">
            <div className="space-y-8 transition-all duration-500 ease-in-out">

                {/* Header */}
                <div className="flex justify-between items-start border-b border-slate-800/50 pb-6 mb-10">
                    <div>
                        <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-orange-500 to-amber-500">
                            RSM Knowledge Manager
                        </h1>
                        <p className="text-slate-400 mt-2">
                            Empower your AI with superhuman knowledge of your processes and codebase.
                        </p>
                    </div>
                    <Link
                        href="/knowledge/transcripts"
                        className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 hover:border-cyan-500/40 hover:text-cyan-300 transition-colors"
                    >
                        <ScrollText className="w-4 h-4" />
                        Meeting-Transcripte
                    </Link>
                </div>

                <div className={`grid gap-8 transition-all duration-500 ${tab === 'chat' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'}`}>
                    
                    {/* Status Card - Hide in Chat Mode for space */}
                    <div className={`${tab === 'chat' ? 'hidden' : 'block md:col-span-1'}`}>
                        <Card className="bg-slate-900 border-slate-800 h-fit">
                            <CardHeader>
                                <CardTitle className="text-lg flex items-center gap-2 text-white">
                                    <Server className="w-5 h-5 text-cyan-500" />
                                    Knowledge Sources
                                </CardTitle>
                                <CardDescription className="text-slate-400">Federated Azure Indices</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                {loadingIndices ? (
                                    <div className="flex items-center justify-center py-8">
                                        <Loader2 className="w-6 h-6 text-cyan-500 animate-spin" />
                                    </div>
                                ) : availableIndices.length === 0 ? (
                                    <div className="text-center py-8 text-slate-500 italic text-sm">Noch keine Indizes vorhanden.</div>
                                ) : (
                                    (() => {
                                        const globals = availableIndices.filter((i) => i.group === "global");
                                        const shared = availableIndices.filter((i) => i.group === "shared");
                                        const customers = availableIndices.filter((i) => i.group === "customer");
                                        const renderRow = (idx: AvailableIndex, hubScope?: "customers" | "shared") => {
                                            const active = idx.name === exploreIndex;
                                            const dotColor = idx.color || (active ? "#06b6d4" : "#475569");
                                            return (
                                                <div
                                                    key={idx.name}
                                                    onClick={() => setExploreIndex(idx.name)}
                                                    className={`flex justify-between items-center p-3 rounded-lg border transition-all cursor-pointer ${active ? 'bg-slate-900 border-cyan-500/50 shadow-lg shadow-cyan-900/10' : 'bg-slate-950 border-slate-800/60 hover:border-cyan-500/30'}`}
                                                >
                                                    <div className="flex flex-col min-w-0">
                                                        <span className={`text-sm font-bold flex items-center gap-2 ${active ? 'text-cyan-400' : 'text-slate-300'}`}>
                                                            <div
                                                                className={`w-1.5 h-1.5 rounded-full ${active ? 'animate-pulse shadow-[0_0_8px_rgba(6,182,212,0.5)]' : ''}`}
                                                                style={{ backgroundColor: dotColor }}
                                                            />
                                                            <span className="truncate">{idx.label}</span>
                                                        </span>
                                                        <span className="text-[10px] text-slate-500 font-mono truncate">
                                                            {idx.customerSlug ? idx.name : (idx.isDefault ? "Default Index" : "Custom Index")}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant="outline" className={`text-[10px] border-0 h-5 px-1.5 ${active ? 'bg-cyan-950 text-cyan-400' : 'bg-slate-900 text-slate-500'}`}>
                                                            {idx.documentCount}
                                                        </Badge>
                                                        {idx.customerSlug && hubScope && (
                                                            <Link
                                                                href={`/knowledge/${hubScope}/${idx.customerSlug}`}
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="text-[10px] text-cyan-400 hover:underline whitespace-nowrap"
                                                                title="Hub öffnen"
                                                            >
                                                                Hub →
                                                            </Link>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        };
                                        return (
                                            <>
                                                {globals.length > 0 && (
                                                    <div className="space-y-2">
                                                        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold px-1">Global</div>
                                                        {globals.map((i) => renderRow(i))}
                                                    </div>
                                                )}
                                                {shared.length > 0 && (
                                                    <div className="space-y-2 mt-4">
                                                        <div className="flex items-center justify-between px-1">
                                                            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Geteilt</div>
                                                            <Link href="/knowledge/shared" className="text-[10px] text-indigo-400 hover:underline">
                                                                Alle anzeigen →
                                                            </Link>
                                                        </div>
                                                        {shared.map((i) => renderRow(i, "shared"))}
                                                    </div>
                                                )}
                                                {customers.length > 0 && (
                                                    <div className="space-y-2 mt-4">
                                                        <div className="flex items-center justify-between px-1">
                                                            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Kunden</div>
                                                            <Link href="/knowledge/customers" className="text-[10px] text-cyan-400 hover:underline">
                                                                Alle anzeigen →
                                                            </Link>
                                                        </div>
                                                        {customers.map((i) => renderRow(i, "customers"))}
                                                    </div>
                                                )}
                                            </>
                                        );
                                    })()
                                )}
                            </CardContent>
                        </Card>
                    </div>

                    {/* Main Content Area */}
                    <Card className={`bg-slate-900 border-slate-800 backdrop-blur-sm transition-all duration-500 ${tab === 'chat' ? 'col-span-1 shadow-2xl' : 'md:col-span-2'}`}>
                        <Tabs value={tab} onValueChange={setTab} className="w-full">
                            <CardHeader className="border-b border-slate-800 pb-0 pt-6 px-6">
                                <TabsList className="bg-slate-950 w-full justify-start h-14 p-1 border border-slate-800">
                                    <TabsTrigger
                                        value="customers"
                                        className="h-12 px-6 border-2 border-transparent data-[state=active]:border-blue-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-blue-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1"
                                    >
                                        <Users className="w-4 h-4 mr-2" /> Kunden
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="shared"
                                        className="h-12 px-6 border-2 border-transparent data-[state=active]:border-indigo-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-indigo-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1"
                                    >
                                        <BrainCircuit className="w-4 h-4 mr-2" /> Geteiltes Wissen
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="upload"
                                        className="h-12 px-6 border-2 border-transparent data-[state=active]:border-orange-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-orange-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1"
                                    >
                                        <Upload className="w-4 h-4 mr-2" /> Ingest Data
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="manage"
                                        className="h-12 px-6 border-2 border-transparent data-[state=active]:border-cyan-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-cyan-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1"
                                    >
                                        <Search className="w-4 h-4 mr-2" /> Explore Index
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="chat"
                                        className="h-12 px-6 border-2 border-transparent data-[state=active]:border-emerald-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-emerald-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1 ml-auto"
                                    >
                                        <MessageSquare className="w-4 h-4 mr-2" /> Architect Chat
                                    </TabsTrigger>
                                </TabsList>
                            </CardHeader>

                            <CardContent className="p-0">
                                {/* Kunden Tab */}
                                <TabsContent value="customers" className="m-0 p-6">
                                    <CustomersOverview compact />
                                </TabsContent>

                                {/* Geteiltes Wissen Tab */}
                                <TabsContent value="shared" className="m-0 p-6">
                                    <CustomersOverview compact scope="shared" />
                                </TabsContent>

                                {/* Upload Tab */}
                                <TabsContent value="upload" className="space-y-6 m-0 p-6">

                                    
                                    <div className="grid grid-cols-2 gap-4">
                                        {/* Drag Drop Area */}
                                        <div className={`col-span-2 border border-dashed rounded-xl p-8 text-center bg-slate-900 backdrop-blur-sm transition-all cursor-pointer group hover:shadow-2xl ${file ? 'border-orange-500/50 bg-orange-950/20' : 'border-slate-700 hover:border-slate-500 hover:bg-slate-900'}`}>
                                            <Input 
                                                type="file" 
                                                accept=".pdf,.zip,.al,.txt,.md,.json,.xml,.csv"
                                                onChange={handleFileChange}
                                                className="hidden" 
                                                id="file-upload"
                                            />
                                            <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center gap-4 w-full h-full">
                                                <div className="w-16 h-16 rounded-full bg-slate-950 border border-slate-800 group-hover:bg-slate-800 flex items-center justify-center transition-all shadow-lg group-hover:scale-110 group-hover:border-emerald-500/30">
                                                    {file ? <CheckCircle className="w-8 h-8 text-orange-500 animate-in zoom-in spin-in-90 duration-300"/> : <Upload className="w-8 h-8 text-slate-400 group-hover:text-emerald-400 transition-colors"/>}
                                                </div>
                                                <div>
                                                    <h3 className="text-lg font-bold text-slate-200 group-hover:text-white transition-colors">
                                                        {file ? file.name : "Upload File or ZIP"}
                                                    </h3>
                                                    <p className="text-sm text-slate-400 mt-2 group-hover:text-slate-300 transition-colors">
                                                        {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : "Support for .zip (Code), .al, .pdf, .md, .json, .txt"}
                                                    </p>
                                                </div>
                                            </label>
                                        </div>

                                        {/* GitHub Import */}
                                        <div className="col-span-2 md:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center gap-4 hover:border-slate-600 transition-colors group">
                                            <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 group-hover:border-slate-600 transition-colors">
                                                <Github className="w-6 h-6 text-white" />
                                            </div>
                                            <div className="flex-1">
                                                <Label className="text-xs text-slate-400 uppercase font-bold tracking-wider mb-1 block">Import from GitHub</Label>
                                                <Input 
                                                    value={githubUrl}
                                                    onChange={(e) => {
                                                        setGithubUrl(e.target.value);
                                                        setFile(null); // Clear manual file if URL is typed
                                                    }}
                                                    placeholder="https://github.com/microsoft/AL/tree/main"
                                                    className="mt-1 bg-slate-950/50 border-slate-700 text-slate-200 placeholder:text-slate-500 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 rounded-lg h-10 transition-all font-mono text-sm"
                                                />
                                            </div>
                                        </div>

                                        {/* Target Index Selector */}
                                        <div className="col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between hover:border-slate-600 transition-colors group">
                                            <div className="flex items-center gap-4">
                                                <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 group-hover:border-slate-600 transition-colors">
                                                    <Server className="w-6 h-6 text-cyan-500" />
                                                </div>
                                                <div className="flex-1">
                                                    <Label className="text-xs text-slate-400 uppercase font-bold tracking-wider mb-1 block">Target Index</Label>
                                                    <div className="flex gap-2">
                                                        <select
                                                            value={targetIndex}
                                                            onChange={(e) => setTargetIndex(e.target.value)}
                                                            className="bg-transparent border-none text-slate-200 font-bold focus:ring-0 p-0 cursor-pointer w-full text-sm [&>option]:bg-slate-950 [&>optgroup]:bg-slate-950 [&>optgroup]:text-cyan-400"
                                                        >
                                                            {(() => {
                                                                const globals = availableIndices.filter((i) => i.group === "global");
                                                                const shared = availableIndices.filter((i) => i.group === "shared");
                                                                const customers = availableIndices.filter((i) => i.group === "customer");
                                                                return (
                                                                    <>
                                                                        {globals.length > 0 && (
                                                                            <optgroup label="Global">
                                                                                {globals.map((idx) => (
                                                                                    <option key={idx.name} value={idx.name}>
                                                                                        {idx.label}{idx.isDefault ? " (Default)" : ""}
                                                                                    </option>
                                                                                ))}
                                                                            </optgroup>
                                                                        )}
                                                                        {shared.length > 0 && (
                                                                            <optgroup label="Geteiltes Wissen">
                                                                                {shared.map((idx) => (
                                                                                    <option key={idx.name} value={idx.name}>
                                                                                        {idx.label}
                                                                                    </option>
                                                                                ))}
                                                                            </optgroup>
                                                                        )}
                                                                        {customers.length > 0 && (
                                                                            <optgroup label="Kunden">
                                                                                {customers.map((idx) => (
                                                                                    <option key={idx.name} value={idx.name}>
                                                                                        {idx.label}
                                                                                    </option>
                                                                                ))}
                                                                            </optgroup>
                                                                        )}
                                                                        <option value="create_new" className="text-cyan-400 font-bold">+ Neuer Index …</option>
                                                                    </>
                                                                );
                                                            })()}
                                                        </select>
                                                    </div>
                                                </div>
                                            </div>
                                            
                                            {targetIndex === "create_new" && (
                                                <div className="mt-3 pt-3 border-t border-slate-800 animate-in slide-in-from-top-2 fade-in space-y-3">
                                                    <div>
                                                        <Label className="text-xs text-orange-400 uppercase font-bold tracking-wider mb-1 block">New Index Name</Label>
                                                        <div className="flex gap-2">
                                                            <Input 
                                                                value={customIndex}
                                                                onChange={(e) => setCustomIndex(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                                                                placeholder="e.g. bc-customer-sales"
                                                                className="bg-slate-950/80 border-slate-700 text-slate-200 font-mono text-sm h-9 focus:border-orange-500"
                                                                autoFocus
                                                            />
                                                            <Button 
                                                                onClick={handleCreate}
                                                                disabled={!customIndex || isUploading}
                                                                size="sm"
                                                                className="bg-orange-500/20 text-orange-400 border border-orange-500/50 hover:bg-orange-500/30 whitespace-nowrap"
                                                            >
                                                                <Server className="w-3 h-3 mr-1.5" />
                                                                Initialize Now
                                                            </Button>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2 p-2 rounded bg-slate-900/50 border border-slate-800">
                                                        <CheckCircle className="w-3 h-3 text-emerald-500" />
                                                        <span className="text-[10px] text-slate-400 font-mono">
                                                            Applies Schema: <span className="text-emerald-400">AL-Architect v2</span> (Vectors + Metadata)
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <Badge variant="outline" className="border-cyan-900 bg-cyan-950 text-cyan-400 self-start mt-2">
                                                {effectiveIndex === "bc-expert-index" ? "Active" : effectiveIndex === "create_new" ? "New" : "Reference"}
                                            </Badge>
                                        </div>

                                        {/* AI Settings */}
                                        <div className="col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between hover:border-slate-600 transition-colors">
                                            <div className="flex items-center gap-3">
                                                <div className={`p-2 rounded-lg transition-colors ${useDeepAnalysis ? 'bg-purple-500/20 text-purple-400' : 'bg-slate-950 text-slate-500 border border-slate-800'}`}>
                                                    <BrainCircuit className="w-5 h-5" />
                                                </div>
                                                <div>
                                                    <div className="font-bold text-slate-200">Deep Semantic Analysis</div>
                                                    <div className="text-xs text-slate-400 font-medium">Uses GPT-5 to analyze business logic (Higher Cost).</div>
                                                    <div className="text-[10px] text-slate-500 mt-0.5">Note: Basic embedding cost applies to all uploads.</div>
                                                    {dailyCost && (
                                                        <div className="flex items-center gap-2 mt-1.5 text-xs text-amber-500 font-mono bg-amber-950/30 px-2 py-0.5 rounded border border-amber-900/50 w-fit">
                                                            <Coins className="w-3 h-3" />
                                                            <span>
                                                                Total Usage: {dailyCost.totalTokens.toLocaleString()} tokens 
                                                                <span className="opacity-75 list-none ml-2">
                                                                    (~${((dailyCost.totalTokens / 1000000) * 4.81).toFixed(4)})
                                                                </span>
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                            <Switch 
                                                checked={useDeepAnalysis}
                                                onCheckedChange={setUseDeepAnalysis}
                                                className="data-[state=checked]:bg-purple-600"
                                            />
                                        </div>
                                    </div>

                                    <Button 
                                        onClick={handleUpload} 
                                        disabled={(!file && !githubUrl) || isUploading}
                                        className={`w-full h-12 text-md font-bold shadow-lg transition-all border border-transparent ${
                                            status === 'success' 
                                            ? 'bg-green-600 hover:bg-green-700 text-white' 
                                            : 'bg-gradient-to-r from-orange-600 to-orange-500 hover:from-orange-500 hover:to-orange-400 text-white shadow-orange-500/20'
                                        }`}
                                    >
                                        {isUploading ? (
                                            <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> {useDeepAnalysis ? "Analyzing & Indexing..." : "Indexing..."}</>
                                        ) : status === 'success' ? (
                                            <><CheckCircle className="mr-2 h-5 w-5" /> Completed</>
                                        ) : (
                                            githubUrl ? "Start GitHub Import" : (file ? "Start File Ingestion" : "Select File or URL to Start")
                                        )}
                                    </Button>
                                    
                                    {/* Logs */}
                                    <div className="bg-slate-950 rounded-xl border border-slate-800 p-4 font-mono text-xs h-[200px] flex flex-col shadow-inner">
                                        <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-800/50">
                                            <span className="text-slate-500 uppercase font-bold tracking-wider text-[10px]">System Logs</span>
                                            <div className="flex gap-1.5">
                                                <div className="w-2 h-2 rounded-full bg-red-500/50"></div>
                                                <div className="w-2 h-2 rounded-full bg-yellow-500/50"></div>
                                                <div className="w-2 h-2 rounded-full bg-green-500/50"></div>
                                            </div>
                                        </div>
                                        <ScrollArea className="flex-1">
                                            <div className="space-y-1.5">
                                                {logs.map((log, i) => (
                                                    <div key={i} className="text-slate-300 border-l-2 border-slate-700 pl-3 py-0.5 hover:bg-slate-900/50 transition-colors">
                                                        {log}
                                                    </div>
                                                ))}
                                                {logs.length === 0 && <span className="text-slate-600 italic pl-3">Ready for input...</span>}
                                                <div ref={logsEndRef} />
                                            </div>
                                        </ScrollArea>
                                    </div>
                                </TabsContent>

                                {/* Manage Tab */}
                                <TabsContent value="manage" className="mt-0 p-6">
                                    <div className="flex justify-between items-center mb-4">
                                        <div className="flex items-center gap-4">
                                            <h3 className="text-lg font-bold text-slate-200">Index Content</h3>
                                            <select 
                                                value={exploreIndex}
                                                onChange={(e) => setExploreIndex(e.target.value)}
                                                className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-orange-400 font-mono focus:border-orange-500 outline-none"
                                            >
                                                {availableIndices.map(idx => (
                                                    <option key={idx.name} value={idx.name}>{idx.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <Button variant="ghost" size="sm" onClick={() => fetchFiles(exploreIndex)} className="text-slate-400 hover:text-white hover:bg-slate-800">
                                            <RefreshCw className={`w-4 h-4 ${loadingFiles ? 'animate-spin' : ''}`} />
                                        </Button>
                                    </div>

                                    <Input placeholder="Filter files..." className="mb-4 bg-slate-900/50 border-slate-700/50 text-slate-200 focus:border-emerald-500/50 focus:ring-emerald-500/20 placeholder:text-slate-500" />

                                    <ScrollArea className="h-[500px] pr-4">
                                        <div className="space-y-2">
                                            {existingFiles.length === 0 && !loadingFiles && (
                                                <div className="text-center py-12 text-slate-500">
                                                    Index is empty.
                                                </div>
                                            )}
                                            {existingFiles.map((f) => (
                                                <div key={f.name} className="flex items-center justify-between p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl group hover:border-slate-600 hover:bg-slate-800/50 transition-all shadow-sm hover:shadow-md">
                                                    <div className="flex items-center gap-4 overflow-hidden">
                                                        <div className={`p-2.5 rounded-lg shrink-0 ${f.isArchive ? 'bg-orange-500/10 text-orange-400' : f.name.endsWith('.pdf') ? 'bg-red-500/10 text-red-400' : 'bg-blue-500/10 text-blue-400'}`}>
                                                            {f.isArchive ? <Server className="w-5 h-5" /> : f.name.endsWith('.pdf') ? <FileText className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-medium text-slate-200 text-sm truncate" title={f.name}>{f.name}</div>
                                                            <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                                                                <Badge variant="outline" className="border-slate-800 bg-slate-950 text-slate-500 text-[10px] h-5 px-1.5 py-0">
                                                                    {f.count} vectors
                                                                </Badge>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <Button 
                                                        variant="ghost" 
                                                        size="sm"
                                                        className="text-slate-500 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition-all h-9 w-9 p-0 rounded-lg opacity-60 group-hover:opacity-100"
                                                        onClick={() => handleDeleteClick(f.name)}
                                                        disabled={deletingFile === f.name}
                                                    >
                                                        {deletingFile === f.name ? (
                                                            <Loader2 className="w-4 h-4 animate-spin" />
                                                        ) : (
                                                            <Trash2 className="w-4 h-4" />
                                                        )}
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    </ScrollArea>
                                </TabsContent>

                                {/* Chat Tab */}
                                <TabsContent value="chat" className="mt-0 h-[75vh] flex flex-col relative bg-slate-950 rounded-b-xl overflow-hidden border-t border-slate-800">
                                    <div className="absolute inset-0 bg-gradient-to-tr from-emerald-900/10 to-transparent pointer-events-none" />
                                    
                                    {/* Native Scroll Area for Smart Scrolling */}
                                    <div 
                                        ref={scrollRef}
                                        onScroll={handleScroll}
                                        className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent custom-scroll-area"
                                    >
                                        <div className="space-y-8 w-full max-w-[95%] mx-auto pb-4">
                                            {messages.length === 0 && (
                                                <div className="flex flex-col items-center justify-center py-24 text-center opacity-0 animate-in fade-in duration-700 slide-in-from-bottom-4">
                                                    <div className="w-20 h-20 rounded-2xl bg-slate-900/50 flex items-center justify-center mb-6 shadow-xl border border-slate-800">
                                                        <Sparkles className="w-10 h-10 text-emerald-400" />
                                                    </div>
                                                    <h3 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-b from-white to-slate-400">
                                                        Architect AI Ready
                                                    </h3>
                                                    <p className="text-slate-400 mt-2 max-w-md">
                                                        I have studied your indexed codebase. Ask me about logic, dependencies, or request code generation.
                                                    </p>
                                                    <div className="grid grid-cols-2 gap-4 mt-8 w-full max-w-lg">
                                                        {["How do I create a new API endpoint?", "Analyze the Purchase Header table", "Explain the validation logic", "Generate a test for this Codeunit"].map((q, i) => (
                                                            <button 
                                                                key={i}
                                                                onClick={() => setQuestion(q)}
                                                                className="text-xs text-left p-4 rounded-xl bg-slate-900/50 border border-slate-800 hover:bg-slate-800 hover:border-emerald-500/50 hover:text-emerald-300 text-slate-400 transition-all shadow-sm transform hover:scale-[1.02]"
                                                            >
                                                                {q}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {messages.map((msg, i) => (
                                                <div key={i} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-4 duration-500 fill-mode-backwards`} style={{animationDelay: `${i * 50}ms`}}>
                                                    
                                                    {msg.role === 'assistant' && (
                                                        <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center flex-shrink-0 shadow-lg mt-1">
                                                            <Bot className="w-6 h-6 text-emerald-400" />
                                                        </div>
                                                    )}

                                                    <div className={`max-w-[100%] rounded-2xl p-5 shadow-sm group ${
                                                        msg.role === 'user' 
                                                            ? 'bg-emerald-600 text-white rounded-tr-none' 
                                                            : 'bg-slate-900/90 border border-slate-800 text-slate-200 rounded-tl-none ring-1 ring-white/5'
                                                    }`}>
                                                        {msg.role === 'user' ? (
                                                            <p className="whitespace-pre-wrap text-sm leading-7 font-medium tracking-wide">{msg.content}</p>
                                                        ) : (
                                                            <div className="flex flex-col w-full">
                                                                <div className="prose prose-invert prose-sm max-w-none 
                                                                    [&>p]:leading-7 [&>p]:text-slate-200
                                                                    [&>h3]:text-emerald-400 [&>h3]:font-bold [&>h3]:mt-6 [&>h3]:mb-3
                                                                    [&>ul]:my-4 [&>ul]:list-disc [&>ul]:pl-4 
                                                                    [&>li]:text-slate-200 [&>li]:my-1
                                                                    [&>pre]:bg-[#0d1117] [&>pre]:border [&>pre]:border-slate-800 [&>pre]:p-0 [&>pre]:rounded-xl [&>pre]:my-4 [&>pre]:shadow-inner [&>pre]:overflow-hidden
                                                                    [&>code]:bg-slate-800/50 [&>code]:text-emerald-300 [&>code]:px-1.5 [&>code]:py-0.5 [&>code]:rounded-md [&>code]:before:content-none [&>code]:after:content-none
                                                                ">
                                                                    <ReactMarkdown 
                                                                        remarkPlugins={[remarkGfm]}
                                                                        components={{
                                                                            a: ({node, ...props}) => (
                                                                                <a {...props} className="text-emerald-400 hover:text-emerald-300 hover:underline transition-colors font-medium break-all" target="_blank" rel="noopener noreferrer" />
                                                                            ),
                                                                            code({node, className, children, ...props}) {
                                                                                const match = /language-(\w+)/.exec(className || '')
                                                                                const codeText = String(children).replace(/\n$/, '');
                                                                                
                                                                                if (match) {
                                                                                    return (
                                                                                        <CodeBlock language={match[1]} value={codeText} {...props} />
                                                                                    );
                                                                                }

                                                                                return (
                                                                                    <code className="bg-slate-950 text-orange-300 rounded px-1 py-0.5" {...props}>
                                                                                        {children}
                                                                                    </code>
                                                                                )
                                                                            }
                                                                        }}
                                                                    >
                                                                        {msg.content}
                                                                    </ReactMarkdown>
                                                                </div>
                                                                
                                                                {/* Feedback UI */}
                                                                {msg.interactionId && !isChatting && (
                                                                    <div className="mt-4 pt-4 border-t border-slate-800 flex items-center justify-between animate-in fade-in duration-500">
                                                                        <span className="text-xs text-slate-500 font-mono tracking-tight opacity-70 hover:opacity-100 transition-opacity">
                                                                            ID: {msg.interactionId.substring(0, 8)}
                                                                        </span>
                                                                        <div className="flex gap-1 bg-slate-950/50 rounded-lg p-0.5 border border-slate-800/50">
                                                                            <Button
                                                                                variant="ghost" 
                                                                                size="icon"
                                                                                className={`h-7 w-7 rounded-md ${msg.feedback === 'thumbs_up' ? 'text-emerald-400 bg-emerald-950/50 hover:bg-emerald-900/50' : 'text-slate-500 hover:text-emerald-400 hover:bg-slate-800'} transition-all`}
                                                                                onClick={() => handleFeedback(i, 'thumbs_up')}
                                                                                disabled={!!msg.feedback}
                                                                                title="Helpful"
                                                                            >
                                                                                <ThumbsUp className="w-3.5 h-3.5" />
                                                                            </Button>
                                                                             <Button
                                                                                variant="ghost" 
                                                                                size="icon"
                                                                                className={`h-7 w-7 rounded-md ${msg.feedback === 'thumbs_down' ? 'text-red-400 bg-red-950/50 hover:bg-red-900/50' : 'text-slate-500 hover:text-red-400 hover:bg-slate-800'} transition-all`}
                                                                                onClick={() => handleFeedback(i, 'thumbs_down')}
                                                                                disabled={!!msg.feedback}
                                                                                title="Not Helpful"
                                                                            >
                                                                                <ThumbsDown className="w-3.5 h-3.5" />
                                                                            </Button>
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {msg.role === 'user' && (
                                                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center flex-shrink-0 shadow-lg mt-1">
                                                            <User className="w-6 h-6 text-white" />
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                            
                                            {isChatting && (
                                                <div className="flex gap-4">
                                                    <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center flex-shrink-0 animate-pulse">
                                                        <Bot className="w-6 h-6 text-emerald-400" />
                                                    </div>
                                                    <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl rounded-tl-none flex items-center gap-3">
                                                        <span className="relative flex h-3 w-3">
                                                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                                          <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                                                        </span>
                                                        <span className="text-xs font-mono text-emerald-400 font-bold tracking-wider">Architect is reasoning...</span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    
                                    {/* Input Area - Now Relative/Sticky */}
                                    <div className="w-full p-6 bg-slate-950/80 backdrop-blur-xl border-t border-slate-800/50 z-20 flex-none">
                                        <div className="flex justify-center mb-2 gap-4 flex-wrap">
                                            {/* Source Filter Dropdown */}
                                            <div className="flex items-center gap-2 bg-slate-900/80 px-3 py-1 rounded-full border border-slate-800 transition-all hover:border-slate-700">
                                                <Label className="text-xs text-slate-400 font-medium">Source:</Label>
                                                <select 
                                                    value={sourceFilter}
                                                    onChange={(e) => setSourceFilter(e.target.value)}
                                                    className="bg-transparent text-xs text-emerald-400 font-mono border-0 focus:ring-0 cursor-pointer"
                                                >
                                                    <option value="all" className="bg-slate-900">All Files</option>
                                                    {existingFiles.map(f => (
                                                        <option key={f.name} value={f.name} className="bg-slate-900">{f.name.length > 30 ? f.name.substring(0, 30) + '...' : f.name}</option>
                                                    ))}
                                                </select>
                                            </div>

                                            {/* Thinking Level Dropdown */}
                                            <div className="flex items-center gap-2 bg-slate-900/80 px-3 py-1 rounded-full border border-slate-800 transition-all hover:border-slate-700">
                                                <Label className="text-xs text-slate-400 font-medium">Thinking:</Label>
                                                <select 
                                                    value={thinkingLevel}
                                                    onChange={(e) => setThinkingLevel(e.target.value as "low" | "medium" | "high")}
                                                    className="bg-transparent text-xs text-purple-400 font-mono border-0 focus:ring-0 cursor-pointer"
                                                >
                                                    <option value="low" className="bg-slate-900">⚡ Quick</option>
                                                    <option value="medium" className="bg-slate-900">🧠 Standard</option>
                                                    <option value="high" className="bg-slate-900">🔬 Deep</option>
                                                </select>
                                            </div>

                                            {/* Deep Research Toggle */}
                                            <div className="flex items-center gap-2 bg-slate-900/80 px-3 py-1 rounded-full border border-slate-800 transition-all hover:border-slate-700">
                                                <Switch 
                                                    id="deep-research-mode"
                                                    checked={useDeepAnalysis}
                                                    onCheckedChange={setUseDeepAnalysis}
                                                    className="scale-75"
                                                />
                                                <Label htmlFor="deep-research-mode" className="text-xs text-slate-400 font-medium cursor-pointer flex items-center gap-1">
                                                    <BrainCircuit className="w-3 h-3 text-purple-400" />
                                                    Deep Research
                                                </Label>
                                            </div>
                                        </div>

                                        <form onSubmit={handleUserSubmit} className="flex gap-4 w-full max-w-[95%] mx-auto relative group items-end">
                                            <div className="relative flex-1">
                                                <Textarea 
                                                    value={question}
                                                    onChange={(e) => {
                                                        setQuestion(e.target.value);
                                                        // Auto-grow hack if resizing not built-in or for smooth native feel
                                                        e.target.style.height = 'auto';
                                                        e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`;
                                                    }}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' && !e.shiftKey) {
                                                            e.preventDefault();
                                                            handleUserSubmit(e);
                                                        }
                                                    }}
                                                    placeholder={useDeepAnalysis ? "Ask complex architectural questions (Agent Active)..." : "Ask about your Business Central code..."}
                                                    className={`w-full pl-5 pr-4 py-3 bg-slate-900/90 border-slate-700/50 rounded-xl text-slate-100 placeholder:text-slate-400 focus:ring-4 focus:bg-slate-950 transition-all shadow-inner text-md min-h-[56px] resize-none ${
                                                        useDeepAnalysis ? "focus:border-purple-500/50 focus:ring-purple-500/10" : "focus:border-emerald-500/50 focus:ring-emerald-500/10"
                                                    }`}
                                                    disabled={isChatting}
                                                />
                                            </div>
                                            <Button 
                                                type="submit" 
                                                disabled={!question.trim() || isChatting}
                                                className={`h-12 w-14 rounded-xl shadow-lg transition-all duration-300 flex-shrink-0 ${
                                                    question.trim() 
                                                    ? (useDeepAnalysis ? 'bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400' : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400') + ' text-white scale-100'
                                                    : 'bg-slate-800 text-slate-500 scale-95 opacity-50'
                                                }`}
                                            >
                                                {isChatting ? <Loader2 className="w-6 h-6 animate-spin" /> : <Send className="w-6 h-6" />}
                                            </Button>
                                        </form>
                                        <div className="text-center mt-3">
                                             <span className="text-[10px] text-slate-600 font-mono tracking-widest uppercase opacity-50">Press Enter to Send, Shift+Enter for newline</span>
                                        </div>
                                    </div>
                                </TabsContent>
                            </CardContent>
                        </Tabs>
                    </Card>
                </div>
            </div>

            <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
                <DialogContent className="bg-slate-900 border-slate-800 text-slate-100">
                    <DialogHeader>
                        <DialogTitle>Delete File from Index?</DialogTitle>
                        <DialogDescription className="text-slate-400">
                            Are you sure you want to delete <span className="text-white font-mono">{fileToDelete}</span>? 
                            This action cannot be undone and the knowledge will be removed from the AI.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setIsDeleteDialogOpen(false)} className="text-slate-400 hover:text-white hover:bg-slate-800">
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={confirmDelete} className="bg-red-600 hover:bg-red-700 text-white">
                            Delete File
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
        </TileGuard>
    );
}

function CodeBlock({ language, value }: { language: string, value: string }) {
    const [copied, setCopied] = useState(false);

    const onCopy = () => {
        navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const displayLang = language === 'al' ? 'AL / C/AL' : language;

    return (
        <div className="relative group my-4 rounded-xl overflow-hidden border border-slate-800 shadow-2xl">
            <div className="flex items-center justify-between px-4 py-2 bg-[#1e293b] border-b border-slate-700/50">
                <div className="flex items-center gap-2">
                    <div className="flex gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-red-500/20 border border-red-500/50" />
                        <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/20 border border-yellow-500/50" />
                        <div className="w-2.5 h-2.5 rounded-full bg-green-500/20 border border-green-500/50" />
                    </div>
                    <span className="text-xs text-slate-400 font-mono font-bold uppercase ml-2 tracking-wider">{displayLang}</span>
                </div>
                <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 text-slate-400 hover:text-white hover:bg-white/10 transition-all" 
                    onClick={onCopy}
                >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </Button>
            </div>
            <div className="p-0 overflow-x-auto bg-[#0f172a]">
                <pre className="!bg-transparent !m-0 !p-4 font-mono text-sm leading-6">
                    <code className={`language-${language} text-slate-300`}>
                        {value}
                    </code>
                </pre>
            </div>
        </div>
    );
}

