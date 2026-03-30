"use client";

import { useState, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Upload, FileText, Loader2, CheckCircle, XCircle } from "lucide-react";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

export function KnowledgeBaseDialog({ children }: { children: React.ReactNode }) {
    const [file, setFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [logs, setLogs] = useState<string[]>([]);
    const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
    const [isOpen, setIsOpen] = useState(false);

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
                        if (data.status === "success") setStatus("success");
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

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                {children}
            </DialogTrigger>
            <DialogContent className="bg-slate-900 border-slate-700 text-slate-100 sm:max-w-[600px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Upload className="h-5 w-5 text-cyan-500" />
                        Upload to Knowledge Base
                    </DialogTitle>
                </DialogHeader>
                
                <div className="space-y-6 py-4">
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-slate-400">Select PDF Documentation</label>
                        <div className="flex gap-2">
                            <Input 
                                type="file" 
                                accept=".pdf"
                                onChange={handleFileChange}
                                className="bg-slate-800 border-slate-700 text-slate-200 file:text-cyan-400 file:font-medium"
                            />
                        </div>
                        {file && (
                             <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                                <FileText className="h-3 w-3" />
                                {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
                             </div>
                        )}
                    </div>

                    {logs.length > 0 && (
                        <div className="bg-slate-950/50 rounded-md border border-slate-800 p-3">
                            <div className="text-xs font-semibold text-slate-500 mb-2 uppercase">Process Logs</div>
                            <ScrollArea className="h-[150px]">
                                <div className="space-y-1 font-mono text-xs">
                                    {logs.map((log, i) => (
                                        <div key={i} className="text-slate-300 border-l-2 border-slate-800 pl-2 py-0.5">
                                            {log}
                                        </div>
                                    ))}
                                    {isUploading && (
                                        <div className="flex items-center gap-2 text-cyan-500 animate-pulse">
                                            <Loader2 className="h-3 w-3 animate-spin" /> Processing...
                                        </div>
                                    )}
                                </div>
                            </ScrollArea>
                        </div>
                    )}

                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setIsOpen(false)} disabled={isUploading}>
                            Cancel
                        </Button>
                        <Button 
                            onClick={handleUpload} 
                            disabled={!file || isUploading}
                            className={`${status === 'success' ? 'bg-green-600 hover:bg-green-700' : 'bg-cyan-600 hover:bg-cyan-700'} text-white`}
                        >
                            {status === 'success' ? (
                                <>
                                    <CheckCircle className="mr-2 h-4 w-4" /> Done
                                </>
                            ) : status === 'error' ? (
                                <>
                                    <XCircle className="mr-2 h-4 w-4" /> Retry
                                </>
                            ) : (
                                <>
                                    <Upload className="mr-2 h-4 w-4" /> Upload & Index
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
