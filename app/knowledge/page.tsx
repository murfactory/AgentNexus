"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch"; 
import { Label } from "@/components/ui/label";
import { Upload, FileText, Trash2, Loader2, CheckCircle, XCircle, RefreshCw, Server, Search, MessageSquare, Send, Bot, ArrowLeft, Github, BrainCircuit, Settings, User, Sparkles, Copy, Check } from "lucide-react";
import Link from "next/link";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function KnowledgeBasePage() {
    const [file, setFile] = useState<File | null>(null);
    const [githubUrl, setGithubUrl] = useState("");
    const [useDeepAnalysis, setUseDeepAnalysis] = useState(false);
    
    const [isUploading, setIsUploading] = useState(false);
    const [logs, setLogs] = useState<string[]>([]);
    const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
    const [existingFiles, setExistingFiles] = useState<{name: string, count: number}[]>([]);
    const [loadingFiles, setLoadingFiles] = useState(true);
    const [deletingFile, setDeletingFile] = useState<string | null>(null);

    // Dialog State
    const [fileToDelete, setFileToDelete] = useState<string | null>(null);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

    // Chat State
    const [messages, setMessages] = useState<{role: 'user'|'assistant', content: string}[]>([]);
    const [isChatting, setIsChatting] = useState(false);
    const [question, setQuestion] = useState("");
    
    // Auto-scroll State
    const [tab, setTab] = useState("upload");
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

    const fetchFiles = async () => {
        setLoadingFiles(true);
        try {
            const res = await fetch("/api/knowledge-base");
            const data = await res.json();
            if (data.files) {
                setExistingFiles(data.files);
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

    const handleUpload = async () => {
        if (!file && !githubUrl) return;
        setIsUploading(true);
        setLogs([]);
        addLog(`Starting processing...`);
        setStatus("idle");

        try {
            const formData = new FormData();
            if (file) formData.append("file", file);
            if (githubUrl) formData.append("githubUrl", githubUrl);
            formData.append("useSemanticAnalysis", useDeepAnalysis.toString());

            const res = await fetch("/api/knowledge-base", {
                method: "POST",
                body: formData
            });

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
                            // Success Logic:
                            // 1. Reset form
                            setFile(null);
                            setGithubUrl("");
                            
                            // 2. Delayed fetch to ensure Azure Index causes update
                            setTimeout(() => fetchFiles(), 2000); 
                        }
                        if (data.status === "error") throw new Error(data.message);
                    }
                }
            }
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

    const confirmDelete = async () => {
        if (!fileToDelete) return;
        
        const filename = fileToDelete;
        setIsDeleteDialogOpen(false); // Close dialog immediately
        
        // Optimistic update
        setExistingFiles(prev => prev.filter(f => f.name !== filename));
        
        try {
            const res = await fetch(`/api/knowledge-base?filename=${encodeURIComponent(filename)}`, {
                method: "DELETE"
            });
            
            if (!res.ok) {
                // Revert on failure
                console.error("Delete failed");
                alert("Failed to delete file.");
                fetchFiles();
            } else {
                // Success: Do nothing. Trust the optimistic update.
                // The index might take seconds to update, so fetching now would likely bring the file back.
                
                // Optionally: fetch silently in background after a delay
                setTimeout(() => fetchFiles(), 4000);
            }
        } catch (e) {
            console.error(e);
            alert("Error deleting file.");
            fetchFiles(); // Revert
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
                    messages: [...messages, { role: "user", content: userMsg }] 
                })
            });

            if (!res.body) throw new Error("No response body");

            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let assistantMsg = "";
            
            setMessages(prev => [...prev, { role: "assistant", content: "" }]);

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
        <div className="min-h-screen bg-[#0B1120] text-slate-100 p-4 md:p-8 transition-all duration-500">
            <div className={`mx-auto space-y-8 transition-all duration-500 ease-in-out ${tab === 'chat' ? 'max-w-[1800px]' : 'max-w-6xl'}`}>
                
                {/* Header */}
                <div className="flex items-center justify-between border-b border-slate-800/50 pb-6">
                    <div className="flex items-center gap-6">
                        <Link href="/">
                            <Button variant="outline" size="icon" className="border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 h-10 w-10">
                                <ArrowLeft className="w-5 h-5" />
                            </Button>
                        </Link>
                        <div>
                            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-orange-400 to-red-500">
                                RSM Knowledge Manager
                            </h1>
                            <p className="text-slate-400 mt-1">
                                Empower your AI with superhuman knowledge of your processes and codebase.
                            </p>
                        </div>
                    </div>
                    <Link href="/settings?from=/knowledge">
                        <button className="flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/50 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-all text-sm font-medium backdrop-blur-sm">
                            <Settings className="w-4 h-4" />
                            <span>Configure System</span>
                        </button>
                    </Link>
                </div>

                <div className={`grid gap-8 transition-all duration-500 ${tab === 'chat' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'}`}>
                    
                    {/* Status Card - Hide in Chat Mode for space */}
                    <div className={`${tab === 'chat' ? 'hidden' : 'block md:col-span-1'}`}>
                        <Card className="bg-slate-900/50 border-slate-800 h-fit">
                            <CardHeader>
                                <CardTitle className="text-lg flex items-center gap-2 text-white">
                                    <Server className="w-5 h-5 text-cyan-500" />
                                    Azure Index
                                </CardTitle>
                                <CardDescription className="text-slate-400">bc-expert-index</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="flex justify-between items-center p-3 bg-slate-950/50 rounded-lg border border-slate-800/60">
                                    <span className="text-slate-300 text-sm">Indexed Objects</span>
                                    <span className="text-xl font-mono text-cyan-400">{loadingFiles ? "..." : existingFiles.length}</span>
                                </div>
                                <div className="flex justify-between items-center p-3 bg-slate-950/50 rounded-lg border border-slate-800/60">
                                    <span className="text-slate-300 text-sm">Total Vectors</span>
                                    <span className="text-xl font-mono text-cyan-400">{loadingFiles ? "..." : existingFiles.reduce((acc, f) => acc + f.count, 0)}</span>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Main Content Area */}
                    <Card className={`bg-slate-900/80 border-slate-800 backdrop-blur-sm transition-all duration-500 ${tab === 'chat' ? 'col-span-1 shadow-2xl' : 'md:col-span-2'}`}>
                        <Tabs value={tab} onValueChange={setTab} className="w-full">
                            <CardHeader className="border-b border-slate-800 pb-0 pt-6 px-6">
                                <TabsList className="bg-slate-950 w-full justify-start h-14 p-1 border border-slate-800">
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
                                {/* Upload Tab */}
                                <TabsContent value="upload" className="space-y-6 m-0 p-6">

                                    
                                    <div className="grid grid-cols-2 gap-4">
                                        {/* Drag Drop Area */}
                                        <div className={`col-span-2 border-2 border-dashed rounded-xl p-8 text-center bg-slate-950/30 transition-all cursor-pointer group ${file ? 'border-orange-500/50 bg-orange-950/10' : 'border-slate-700 hover:border-slate-500 hover:bg-slate-950/50'}`}>
                                            <Input 
                                                type="file" 
                                                accept=".pdf,.zip,.al,.txt,.md,.json,.xml,.csv"
                                                onChange={handleFileChange}
                                                className="hidden" 
                                                id="file-upload"
                                            />
                                            <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center gap-4 w-full h-full">
                                                <div className="w-16 h-16 rounded-full bg-slate-800 group-hover:bg-slate-700 flex items-center justify-center transition-colors">
                                                    {file ? <CheckCircle className="w-8 h-8 text-orange-500"/> : <Upload className="w-8 h-8 text-slate-300"/>}
                                                </div>
                                                <div>
                                                    <h3 className="text-lg font-bold text-slate-200">
                                                        {file ? file.name : "Upload File or ZIP"}
                                                    </h3>
                                                    <p className="text-sm text-slate-400 mt-1">
                                                        {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : "Support for .zip (Code), .al, .pdf, .md, .json, .txt"}
                                                    </p>
                                                </div>
                                            </label>
                                        </div>

                                        {/* GitHub Import */}
                                        <div className="col-span-2 md:col-span-2 bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center gap-4">
                                            <div className="p-3 bg-slate-900 rounded-lg">
                                                <Github className="w-6 h-6 text-white" />
                                            </div>
                                            <div className="flex-1">
                                                <Label className="text-xs text-slate-400 uppercase font-bold tracking-wider">Import from GitHub</Label>
                                                <Input 
                                                    value={githubUrl}
                                                    onChange={(e) => {
                                                        setGithubUrl(e.target.value);
                                                        setFile(null); // Clear manual file if URL is typed
                                                    }}
                                                    placeholder="https://github.com/microsoft/AL/tree/main"
                                                    className="mt-1 bg-slate-900 border-slate-700 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 text-slate-100 placeholder:text-slate-600 selection:bg-orange-900 selection:text-white"
                                                />
                                            </div>
                                        </div>

                                        {/* AI Settings */}
                                        <div className="col-span-2 bg-slate-900/50 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                <div className={`p-2 rounded-lg ${useDeepAnalysis ? 'bg-purple-500/20 text-purple-400' : 'bg-slate-800 text-slate-500'}`}>
                                                    <BrainCircuit className="w-5 h-5" />
                                                </div>
                                                <div>
                                                    <div className="font-bold text-slate-200">Deep Semantic Analysis</div>
                                                    <div className="text-xs text-slate-400">Uses Claude/GPT-4 to analyze logic (Higher Cost)</div>
                                                </div>
                                            </div>
                                            <Switch 
                                                checked={useDeepAnalysis}
                                                onCheckedChange={setUseDeepAnalysis}
                                            />
                                        </div>
                                    </div>

                                    <Button 
                                        onClick={handleUpload} 
                                        disabled={(!file && !githubUrl) || isUploading}
                                        className={`w-full h-12 text-md font-bold shadow-lg transition-all ${
                                            status === 'success' 
                                            ? 'bg-green-600 hover:bg-green-700 text-white' 
                                            : 'bg-orange-600 hover:bg-orange-500 text-white'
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
                                    <div className="bg-black rounded-lg border border-slate-800 p-4 font-mono text-xs h-[200px] flex flex-col">
                                        <ScrollArea className="flex-1">
                                            <div className="space-y-1">
                                                {logs.map((log, i) => (
                                                    <div key={i} className="text-slate-400 border-l-2 border-slate-800 pl-2">
                                                        {log}
                                                    </div>
                                                ))}
                                                {logs.length === 0 && <span className="text-slate-700 italic">Ready for input...</span>}
                                            </div>
                                        </ScrollArea>
                                    </div>
                                </TabsContent>

                                {/* Manage Tab */}
                                <TabsContent value="manage" className="mt-0 p-6">
                                    <div className="flex justify-between items-center mb-4">
                                        <h3 className="text-lg font-bold text-white">Index Content</h3>
                                        <Button variant="ghost" size="sm" onClick={fetchFiles}>
                                            <RefreshCw className={`w-4 h-4 ${loadingFiles ? 'animate-spin' : ''}`} />
                                        </Button>
                                    </div>

                                    <Input placeholder="Filter files..." className="mb-4 bg-slate-950 border-slate-800" />

                                    <ScrollArea className="h-[500px] pr-4">
                                        <div className="space-y-2">
                                            {existingFiles.length === 0 && !loadingFiles && (
                                                <div className="text-center py-12 text-slate-500">
                                                    Index is empty.
                                                </div>
                                            )}
                                            {existingFiles.map((f) => (
                                                <div key={f.name} className="flex items-center justify-between p-4 bg-slate-950/50 border border-slate-800 rounded-xl group hover:border-slate-600 hover:bg-slate-900 transition-all shadow-sm">
                                                    <div className="flex items-center gap-4 overflow-hidden">
                                                        <div className={`p-2.5 rounded-lg shrink-0 ${f.name.endsWith('.pdf') ? 'bg-red-500/10 text-red-400' : 'bg-blue-500/10 text-blue-400'}`}>
                                                            {f.name.endsWith('.pdf') ? <FileText className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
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
                                        className="flex-1 overflow-y-auto p-6 pb-32 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent custom-scroll-area"
                                    >
                                        <div className="space-y-8 w-full max-w-[95%] mx-auto">
                                            {messages.length === 0 && (
                                                <div className="flex flex-col items-center justify-center py-24 text-center opacity-0 animate-in fade-in duration-700 slide-in-from-bottom-4">
                                                    <div className="w-20 h-20 rounded-2xl bg-slate-900/50 flex items-center justify-center mb-6 shadow-xl border border-slate-800">
                                                        <Sparkles className="w-10 h-10 text-emerald-400" />
                                                    </div>
                                                    <h3 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-b from-white to-slate-400">
                                                        Architect AI Ready
                                                    </h3>
                                                    <p className="text-slate-500 mt-2 max-w-md">
                                                        I have studied your indexed codebase. Ask me about logic, dependencies, or request code generation.
                                                    </p>
                                                    <div className="grid grid-cols-2 gap-4 mt-8 w-full max-w-lg">
                                                        {["How do I create a new API endpoint?", "Analyze the Purchase Header table", "Explain the validation logic", "Generate a test for this Codeunit"].map((q, i) => (
                                                            <button 
                                                                key={i}
                                                                onClick={() => setQuestion(q)}
                                                                className="text-xs text-left p-4 rounded-xl bg-slate-900/50 border border-slate-800 hover:bg-slate-800 hover:border-emerald-500/50 hover:text-emerald-400 transition-all"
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
                                                            <div className="prose prose-invert prose-sm max-w-none 
                                                                [&>p]:leading-7 [&>p]:text-slate-300
                                                                [&>h3]:text-emerald-400 [&>h3]:font-bold [&>h3]:mt-6 [&>h3]:mb-3
                                                                [&>ul]:my-4 [&>ul]:list-disc [&>ul]:pl-4 
                                                                [&>li]:text-slate-300 [&>li]:my-1
                                                                [&>pre]:bg-[#0d1117] [&>pre]:border [&>pre]:border-slate-800 [&>pre]:p-0 [&>pre]:rounded-xl [&>pre]:my-4 [&>pre]:shadow-inner [&>pre]:overflow-hidden
                                                                [&>code]:bg-slate-800/50 [&>code]:text-emerald-300 [&>code]:px-1.5 [&>code]:py-0.5 [&>code]:rounded-md [&>code]:before:content-none [&>code]:after:content-none
                                                            ">
                                                                <ReactMarkdown 
                                                                    remarkPlugins={[remarkGfm]}
                                                                    components={{
                                                                        code({node, className, children, ...props}) {
                                                                            const match = /language-(\w+)/.exec(className || '')
                                                                            const codeText = String(children).replace(/\n$/, '');
                                                                            
                                                                            // Custom Code Block with Copy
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
                                                        <span className="text-xs font-mono text-emerald-400">Architect is reasoning...</span>
                                                    </div>
                                                </div>
                                            )}
                                            
                                            {/* Scroll Anchor - Removed as we use container ref now */}
                                        </div>
                                    </div>
                                    
                                    {/* Floating Input Area */}
                                    <div className="absolute bottom-0 left-0 right-0 p-6 bg-slate-950/80 backdrop-blur-xl border-t border-slate-800/50 z-20">
                                        <form onSubmit={handleUserSubmit} className="flex gap-4 w-full max-w-[95%] mx-auto relative group">
                                            <div className="relative flex-1">
                                                <Input 
                                                    value={question}
                                                    onChange={(e) => setQuestion(e.target.value)}
                                                    placeholder="Ask about your Business Central code..."
                                                    className="w-full pl-5 pr-4 py-6 bg-slate-900/80 border-slate-800 rounded-xl text-slate-200 placeholder:text-slate-500 focus:border-emerald-500/50 focus:ring-4 focus:ring-emerald-500/10 focus:bg-slate-900 transition-all shadow-inner text-md"
                                                    disabled={isChatting}
                                                />
                                            </div>
                                            <Button 
                                                type="submit" 
                                                disabled={!question.trim() || isChatting}
                                                className={`h-auto w-14 rounded-xl shadow-lg transition-all duration-300 ${
                                                    question.trim() 
                                                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white scale-100' 
                                                    : 'bg-slate-800 text-slate-500 scale-95 opacity-50'
                                                }`}
                                            >
                                                {isChatting ? <Loader2 className="w-6 h-6 animate-spin" /> : <Send className="w-6 h-6" />}
                                            </Button>
                                        </form>
                                        <div className="text-center mt-3">
                                             <span className="text-[10px] text-slate-600 font-mono tracking-widest uppercase opacity-50">Press Enter to Send</span>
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
    );
}

function CodeBlock({ language, value }: { language: string, value: string }) {
    const [copied, setCopied] = useState(false);

    const onCopy = () => {
        navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="relative group">
            <div className="flex items-center justify-between px-4 py-2 bg-slate-900/50 border-b border-slate-800 rounded-t-xl">
                <span className="text-xs text-slate-500 font-mono lowercase">{language}</span>
                <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-6 w-6 text-slate-500 hover:text-white hover:bg-slate-800" 
                    onClick={onCopy}
                >
                    {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                </Button>
            </div>
            <div className="p-4 overflow-x-auto">
                <code className={`language-${language} bg-transparent text-sm`}>
                    {value}
                </code>
            </div>
        </div>
    );
}
