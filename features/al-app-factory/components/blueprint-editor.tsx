import { useState, useRef, useEffect } from "react";
import { Button } from "@/shared/components/ui/button";
import { Textarea } from "@/shared/components/ui/textarea";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { X, Send, Wand2, Check, ArrowLeft } from "lucide-react";
import { ProposalViewer, ProposalBlueprint } from "./proposal-viewer";
import ReactMarkdown from 'react-markdown';

interface BlueprintEditorProps {
    blueprint: ProposalBlueprint;
    onUpdate: (blueprint: ProposalBlueprint) => void;
    onApprove: () => void;
    onClose: () => void;
    model: string;
    onDevelop?: () => void;
}

interface Message {
    role: 'user' | 'assistant';
    content: string;
}

export function BlueprintEditor({ blueprint, onUpdate, onApprove, onClose, model, onDevelop }: BlueprintEditorProps) {
    const [messages, setMessages] = useState<Message[]>([
        { role: 'assistant', content: "I am ready to refine the blueprint. What would you like to change?" }
    ]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages]);

    const handleSend = async () => {
        if (!input.trim() || isLoading) return;

        const userMsg: Message = { role: 'user', content: input };
        setMessages(prev => [...prev, userMsg]);
        setInput("");
        setIsLoading(true);

        try {
            const response = await fetch('/api/al-app-factory/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: [...messages, userMsg],
                    mode: 'refine',
                    model: model,
                    blueprint: blueprint
                })
            });

            if (!response.ok) throw new Error('Request failed');

            const data = await response.json();

            if (data.success) {
                try {
                    const newBlueprint = JSON.parse(data.data);
                    onUpdate(newBlueprint);
                    setMessages(prev => [...prev, { role: 'assistant', content: "I have updated the blueprint as requested." }]);
                } catch (e) {
                    setMessages(prev => [...prev, { role: 'assistant', content: "I modified the blueprint, but there was an error processing the JSON. Please try again." }]);
                    console.error("JSON Parse Error", e);
                }
            } else {
                setMessages(prev => [...prev, { role: 'assistant', content: `Sorry, I encountered an error: ${data.error || "Unknown error"}` }]);
            }

        } catch (error) {
            console.error("Error refining blueprint:", error);
            setMessages(prev => [...prev, { role: 'assistant', content: "Network error. Please try again." }]);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col md:flex-row animate-in fade-in duration-300">
            {/* Left Sidebar: Chat */}
            <div className="w-full md:w-[400px] border-r border-white/10 flex flex-col bg-slate-900/80 backdrop-blur-xl">
                <div className="p-4 border-b border-white/10 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-white font-semibold">
                        <Wand2 className="h-5 w-5 text-cyan-400" />
                        <span>Blueprint AI</span>
                    </div>
                    <Button variant="ghost" size="icon" onClick={onClose} className="text-gray-400 hover:text-white" title="Minimize Editor">
                        <ArrowLeft className="h-5 w-5" />
                    </Button>
                </div>

                <ScrollArea className="flex-1 p-4">
                    <div className="space-y-4">
                        {messages.map((msg, i) => (
                            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${msg.role === 'user'
                                    ? 'bg-cyan-600 text-white rounded-tr-none'
                                    : 'bg-white/10 text-gray-200 rounded-tl-none'
                                    }`}>
                                    <ReactMarkdown>{msg.content}</ReactMarkdown>
                                </div>
                            </div>
                        ))}
                        {isLoading && (
                            <div className="flex justify-start">
                                <div className="bg-white/10 rounded-2xl rounded-tl-none px-4 py-3 flex items-center gap-2">
                                    <div className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                                    <div className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                                    <div className="w-2 h-2 bg-cyan-400 rounded-full animate-bounce" />
                                </div>
                            </div>
                        )}
                        <div ref={scrollRef} />
                    </div>
                </ScrollArea>

                <div className="p-4 border-t border-white/10 bg-slate-950/50">
                    <div className="relative">
                        <Textarea
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                            placeholder="Describe changes (e.g., 'Add a status field')..."
                            className="bg-black/20 border-white/10 min-h-[80px] pr-12 resize-none text-white placeholder:text-gray-500 focus-visible:ring-cyan-500/50"
                        />
                        <Button
                            disabled={isLoading || !input.trim()}
                            onClick={handleSend}
                            size="icon"
                            className="absolute bottom-3 right-3 h-8 w-8 bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg shadow-cyan-900/20"
                        >
                            <Send className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            </div>

            {/* Right Area: Viewer */}
            <div className="flex-1 flex flex-col h-full overflow-hidden bg-slate-950 relative">
                {/* Toolbar */}
                <div className="h-16 border-b border-white/10 flex items-center justify-between px-6 bg-slate-900/50 backdrop-blur-sm z-20 shrink-0">
                    <div className="flex items-center gap-2 text-gray-400">
                        {/* Optional: Add breadcrumbs or status here */}
                        <span className="text-sm">Proposal Preview</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button variant="ghost" onClick={onClose} className="hover:bg-white/10 text-gray-300">
                            <X className="h-4 w-4 mr-2" /> Minimize
                        </Button>
                        <Button onClick={onApprove} className="bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/20">
                            <Check className="h-4 w-4 mr-2" /> Approve & Generate Code
                        </Button>
                    </div>
                </div>

                {/* Main Content (No Padding to allow Viewer to control scroll) */}
                <div className="flex-1 overflow-hidden relative">
                    <ProposalViewer blueprint={blueprint} onUpdate={onUpdate} onDevelop={onDevelop} />
                </div>
            </div>
        </div>
    );
}

