"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Upload, FileText, Trash2, Loader2, CheckCircle, XCircle, RefreshCw, Server, Search, MessageSquare, Send, Bot, ArrowLeft } from "lucide-react";
import Link from "next/link";

export default function KnowledgeBasePage() {
    const [file, setFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [logs, setLogs] = useState<string[]>([]);
    const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
    const [existingFiles, setExistingFiles] = useState<{name: string, count: number}[]>([]);
    const [loadingFiles, setLoadingFiles] = useState(true);
    const [deletingFile, setDeletingFile] = useState<string | null>(null);

    // Chat State
    const [question, setQuestion] = useState("");
    const [messages, setMessages] = useState<{role: 'user'|'assistant', content: string}[]>([]);
    const [isChatting, setIsChatting] = useState(false);

    useEffect(() => {
        fetchFiles();
    }, []);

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
        if (!file) return;
        setIsUploading(true);
        setLogs([]);
        addLog(`Starting upload for ${file.name}...`);
        setStatus("idle");

        try {
            const formData = new FormData();
            formData.append("file", file);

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
                            fetchFiles(); // Refresh list after success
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
        }
    };

    const handleDelete = async (filename: string) => {
        if (!confirm(`Are you sure you want to delete all knowledge chunks for '${filename}'?`)) return;
        
        setDeletingFile(filename);
        try {
            const res = await fetch(`/api/knowledge-base?filename=${encodeURIComponent(filename)}`, {
                method: "DELETE"
            });
            if (res.ok) {
                fetchFiles();
            } else {
                alert("Failed to delete file.");
            }
        } catch (e) {
            console.error(e);
            alert("Error deleting file.");
        } finally {
            setDeletingFile(null);
        }
    };

    const handleAsk = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!question.trim()) return;

        const userMsg = question;
        setMessages(prev => [...prev, { role: "user", content: userMsg }]);
        setQuestion("");
        setIsChatting(true);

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
            
            // Add placeholder for assistant
            setMessages(prev => [...prev, { role: "assistant", content: "" }]);

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                const chunk = decoder.decode(value);
                assistantMsg += chunk;
                
                // Live update last message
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

    return (
        <div className="min-h-screen bg-[#0B1120] text-slate-100 p-8">
            <div className="max-w-5xl mx-auto space-y-8">
                
                {/* Header */}
                {/* Header */}
                <div className="flex items-center gap-6 border-b border-slate-800/50 pb-6">
                    <Link href="/">
                        <Button variant="outline" size="icon" className="border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 h-10 w-10">
                            <ArrowLeft className="w-5 h-5" />
                        </Button>
                    </Link>
                    <div>
                        <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-orange-400 to-red-500">
                            Knowledge Base Manager
                        </h1>
                        <p className="text-slate-400 mt-1">
                            Manage PDFs and documentation for the Azure AI Search Index.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    
                    {/* Status Card (Always visible stats) */}
                    <Card className="md:col-span-1 bg-slate-900/50 border-slate-800">
                        <CardHeader>
                            <CardTitle className="text-lg flex items-center gap-2 text-white">
                                <Server className="w-5 h-5 text-cyan-500" />
                                Search Index
                            </CardTitle>
                            <CardDescription className="text-slate-400">bc-expert-index</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex justify-between items-center p-3 bg-slate-950/50 rounded-lg border border-slate-800/60">
                                <span className="text-slate-300 text-sm">Indexed Files</span>
                                <span className="text-xl font-mono text-cyan-400">{loadingFiles ? "..." : existingFiles.length}</span>
                            </div>
                             <div className="flex justify-between items-center p-3 bg-slate-950/50 rounded-lg border border-slate-800/60">
                                <span className="text-slate-300 text-sm">Total Chunks</span>
                                <span className="text-xl font-mono text-cyan-400">{loadingFiles ? "..." : existingFiles.reduce((acc, f) => acc + f.count, 0)}</span>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Main Content Area */}
                    <Card className="md:col-span-2 bg-slate-900/80 border-slate-800 backdrop-blur-sm">
                        <Tabs defaultValue="upload" className="w-full">
                            <CardHeader className="border-b border-slate-800 pb-0 pt-6 px-6">
                                <TabsList className="bg-slate-950 w-full justify-start h-12 p-1 border border-slate-800">
                                    <TabsTrigger 
                                        value="upload" 
                                        className="px-6 border-2 border-transparent data-[state=active]:border-orange-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-orange-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1"
                                    >
                                        <Upload className="w-4 h-4 mr-2" /> Upload New
                                    </TabsTrigger>
                                    <TabsTrigger 
                                        value="manage" 
                                        className="px-6 border-2 border-transparent data-[state=active]:border-cyan-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-cyan-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1"
                                    >
                                        <Search className="w-4 h-4 mr-2" /> Manage Files
                                    </TabsTrigger>
                                    <TabsTrigger 
                                        value="chat" 
                                        className="px-6 border-2 border-transparent data-[state=active]:border-emerald-500 text-slate-300 data-[state=active]:bg-slate-800 data-[state=active]:text-emerald-400 hover:text-white hover:bg-slate-900/50 transition-all rounded-md mx-1 ml-auto"
                                    >
                                        <MessageSquare className="w-4 h-4 mr-2" /> Test Bot
                                    </TabsTrigger>
                                </TabsList>
                            </CardHeader>

                            <CardContent className="p-6">
                                {/* Upload Tab */}
                                <TabsContent value="upload" className="space-y-6 mt-0">
                                    <div className="border-2 border-dashed border-slate-700 hover:border-slate-500 rounded-xl p-10 text-center bg-slate-950/30 hover:bg-slate-950/50 transition-all cursor-pointer group">
                                        <Input 
                                            type="file" 
                                            accept=".pdf"
                                            onChange={handleFileChange}
                                            className="hidden" 
                                            id="file-upload"
                                        />
                                        <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center gap-4 w-full h-full">
                                            <div className="w-20 h-20 rounded-full bg-slate-800 group-hover:bg-slate-700 flex items-center justify-center transition-colors">
                                                <Upload className="w-10 h-10 text-slate-300 group-hover:text-white" />
                                            </div>
                                            <div>
                                                <h3 className="text-xl font-semibold text-slate-200 group-hover:text-white transition-colors">Select Document</h3>
                                                <p className="text-sm text-slate-400 mt-1">PDF files only (max 10MB)</p>
                                            </div>
                                            {file && (
                                                <Badge variant="secondary" className="bg-cyan-950 text-cyan-300 border border-cyan-800 px-4 py-1.5 text-base mt-2">
                                                    <FileText className="w-4 h-4 mr-2" />
                                                    {file.name}
                                                </Badge>
                                            )}
                                        </label>
                                    </div>

                                    <Button 
                                        onClick={handleUpload} 
                                        disabled={!file || isUploading}
                                        className={`w-full h-14 text-lg font-bold shadow-lg transition-all ${
                                            status === 'success' 
                                            ? 'bg-green-600 hover:bg-green-700 text-white shadow-green-900/20' 
                                            : 'bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-500 hover:to-red-500 text-white shadow-orange-900/20'
                                        }`}
                                    >
                                        {isUploading ? (
                                            <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Processing...</>
                                        ) : status === 'success' ? (
                                            <><CheckCircle className="mr-2 h-5 w-5" /> Upload Complete</>
                                        ) : (
                                            "Start Indexing"
                                        )}
                                    </Button>
                                    
                                    {/* Logs Console */}
                                    <div className="bg-black rounded-lg border border-slate-800 p-4 font-mono text-sm h-[300px] flex flex-col">
                                        <div className="text-slate-500 mb-2 flex justify-between">
                                            <span>TERMINAL OUTPUT</span>
                                            {status === 'success' && <span className="text-green-500">DONE</span>}
                                        </div>
                                        <ScrollArea className="flex-1">
                                            <div className="space-y-1">
                                                {logs.length === 0 && <span className="text-slate-700 italic">Waiting for input...</span>}
                                                {logs.map((log, i) => (
                                                    <div key={i} className="text-slate-300 border-l-2 border-slate-800 pl-2">
                                                        {log}
                                                    </div>
                                                ))}
                                            </div>
                                        </ScrollArea>
                                    </div>
                                </TabsContent>

                                {/* Manage Tab */}
                                <TabsContent value="manage" className="mt-0">
                                    <div className="flex justify-between items-center mb-4">
                                        <h3 className="text-lg font-bold text-white">Indexed Documents</h3>
                                        <Button variant="ghost" size="sm" onClick={fetchFiles}>
                                            <RefreshCw className={`w-4 h-4 ${loadingFiles ? 'animate-spin' : ''}`} />
                                        </Button>
                                    </div>

                                    <ScrollArea className="h-[500px] pr-4">
                                        <div className="space-y-2">
                                            {existingFiles.length === 0 && !loadingFiles && (
                                                <div className="text-center py-12 text-slate-500">
                                                    No documents found in index.
                                                </div>
                                            )}
                                            {existingFiles.map((f) => (
                                                <div key={f.name} className="flex items-center justify-between p-4 bg-slate-950 border border-slate-800 rounded-lg hover:border-slate-700 transition-colors">
                                                    <div className="flex items-center gap-3">
                                                        <div className="p-2 bg-slate-900 rounded-md">
                                                            <FileText className="w-5 h-5 text-blue-400" />
                                                        </div>
                                                        <div>
                                                            <div className="font-medium text-slate-200">{f.name}</div>
                                                            <div className="text-xs text-slate-500">{f.count} chunks indexed</div>
                                                        </div>
                                                    </div>
                                                    <Button 
                                                        variant="ghost" 
                                                        className="text-slate-500 hover:text-red-400 hover:bg-slate-900"
                                                        onClick={() => handleDelete(f.name)}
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

                                {/* Chat / Test Tab */}
                                <TabsContent value="chat" className="mt-0 h-[600px] flex flex-col">
                                    <ScrollArea className="flex-1 pr-4 mb-4 border border-slate-800/50 rounded-lg bg-slate-950/30 p-4">
                                        <div className="space-y-4">
                                            {messages.length === 0 && (
                                                <div className="text-center text-slate-500 py-20">
                                                    <Bot className="w-12 h-12 mx-auto mb-4 opacity-50" />
                                                    <p>Ask a question to test the Knowledge Base retrieval.</p>
                                                </div>
                                            )}
                                            {messages.map((msg, i) => (
                                                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                                    <div className={`max-w-[80%] p-3 rounded-lg ${
                                                        msg.role === 'user' 
                                                        ? 'bg-blue-600 text-white' 
                                                        : 'bg-slate-800 text-slate-200 border border-slate-700'
                                                    }`}>
                                                        <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                                                    </div>
                                                </div>
                                            ))}
                                            {isChatting && (
                                                <div className="flex justify-start">
                                                    <div className="bg-slate-800 text-slate-200 border border-slate-700 p-3 rounded-lg">
                                                        <Loader2 className="w-4 h-4 animate-spin" />
                                                    </div>
                                                </div>
                                            )}
                                            {/* Invisible div for auto-scroll */}
                                            <div id="scroll-anchor"></div>
                                        </div>
                                    </ScrollArea>
                                    
                                    <form onSubmit={handleAsk} className="flex gap-2">
                                        <Input 
                                            value={question}
                                            onChange={(e) => setQuestion(e.target.value)}
                                            placeholder="Ask about your documents..."
                                            className="flex-1 bg-slate-950 border-slate-800 text-slate-100 placeholder:text-slate-600"
                                            disabled={isChatting}
                                        />
                                        <Button 
                                            type="submit" 
                                            disabled={!question.trim() || isChatting}
                                            className="bg-emerald-600 hover:bg-emerald-500 text-white"
                                        >
                                            <Send className="w-4 h-4" />
                                        </Button>
                                    </form>
                                </TabsContent>
                            </CardContent>
                        </Tabs>
                    </Card>
                </div>
            </div>
        </div>
    );
}
