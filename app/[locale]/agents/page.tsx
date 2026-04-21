"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Link } from '@/i18n/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowLeft, Plus, Trash2, Send, Settings, ClipboardList, Bot } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { ScrollArea } from '@/shared/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/shared/components/ui/dialog';
import { Label } from '@/shared/components/ui/label';
import { TileGuard } from '@/shared/components/tile-guard';



// --- Interfaces ---

interface Agent {
    id: string;
    name: string;
    role: string;
    description: string;
    icon: React.ReactNode;
    color: string;
    bgColor: string;
    borderColor: string;
}

interface Message {
    role: 'user' | 'assistant';
    content: string;
    agentId?: string;
}

interface Session {
    id: string;
    agentId: string;
    title: string;
    messages: Message[];
    timestamp: Date;
}

// --- Agent Definitions ---

const agents: Agent[] = [
    { 
        id: 'orchestrator', 
        name: 'Major Pain', 
        role: 'Orchestrator', 
        description: 'Leitet das Team & verteilt Aufgaben.', 
        icon: <span className="text-xl">🪖</span>,
        color: 'text-purple-400',
        bgColor: 'bg-purple-500/10',
        borderColor: 'border-purple-500'
    },
    { 
        id: 'git', 
        name: 'Git Günther', 
        role: 'Code & Projekte', 
        description: 'Code-Analyse & Git Operations.', 
        icon: <span className="text-xl">👨‍💻</span>,
        color: 'text-blue-400',
        bgColor: 'bg-blue-500/10',
        borderColor: 'border-blue-500'
    },
    { 
        id: 'doc', 
        name: 'Doku Dieter', 
        role: 'Documentation', 
        description: 'BRDs & Dokumentation.', 
        icon: <span className="text-xl">🤓</span>,
        color: 'text-orange-400',
        bgColor: 'bg-orange-500/10',
        borderColor: 'border-orange-500'
    },
    { 
        id: 'trainer',
        name: 'Trainer Torsten',
        role: 'BC Wissen',
        description: 'Know-How & Best Practices.',
        icon: <span className="text-xl">🎓</span>,
        color: 'text-rose-400',
        bgColor: 'bg-rose-500/10',
        borderColor: 'border-rose-500'
    },
    {
        id: 'mcp',
        name: 'MCP Markus',
        role: 'BC Connector',
        description: 'Echte BC Daten & API.',
        icon: <span className="text-xl">🔌</span>,
        color: 'text-yellow-400',
        bgColor: 'bg-yellow-500/10',
        borderColor: 'border-yellow-500'
    },
    { 
        id: 'estimate', 
        name: 'Schätzer Sigi', 
        role: 'Estimation', 
        description: 'Kalkulation & Aufwände.', 
        icon: <span className="text-xl">🧮</span>, 
        color: 'text-green-400',
        bgColor: 'bg-green-500/10',
        borderColor: 'border-green-500'
    },
    { 
        id: 'pm', 
        name: 'Projekt Peter', 
        role: 'Project Lead', 
        description: 'Management & Übersicht.', 
        icon: <ClipboardList className="w-5 h-5" />, 
        color: 'text-cyan-400',
        bgColor: 'bg-cyan-500/10',
        borderColor: 'border-cyan-500'
    }
];

// --- Helper to create a new session ---
const createSession = (id: string = `session-${Date.now()}`): Session => ({
    id,
    agentId: 'orchestrator',
    title: 'Neuer Chat',
    messages: [{ role: 'assistant', content: 'Hallo! Major Pain am Apparat. Wen soll ich holen?', agentId: 'orchestrator' }],
    timestamp: new Date()
});

// Start with one session immediately
const initialSessions: Session[] = [createSession('default-session')];

export default function AgentsPage() {
    // Layout State
    const [sidebarWidth, setSidebarWidth] = useState(300);
    const [isResizing, setIsResizing] = useState(false);
    
    // Data State
    const [sessions, setSessions] = useState<Session[]>(initialSessions);
    const [activeSessionId, setActiveSessionId] = useState<string | null>('default-session');
    const [inputValue, setInputValue] = useState("");

    // UI State
    const [showSettings, setShowSettings] = useState(false);

    // Derived State
    const activeSession = sessions.find(s => s.id === activeSessionId) || sessions[0]; // Fallback to first if mismatch
    const activeAgentId = activeSession?.agentId || 'orchestrator';
    const activeAgent = agents.find(a => a.id === activeAgentId) || agents[0];

    // Scroll ref to auto-scroll to bottom of chat
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };
    useEffect(() => {
        scrollToBottom();
    }, [activeSession?.messages]);

    // Resizing Logic
    useEffect(() => {
        const resize = (e: MouseEvent) => {
            if (isResizing) {
                const newWidth = e.clientX;
                if (newWidth > 220 && newWidth < 600) {
                    setSidebarWidth(newWidth);
                }
            }
        };
        const stopResizing = () => setIsResizing(false);

        if (isResizing) {
            window.addEventListener('mousemove', resize);
            window.addEventListener('mouseup', stopResizing);
        }
        return () => {
            window.removeEventListener('mousemove', resize);
            window.removeEventListener('mouseup', stopResizing);
        };
    }, [isResizing]);

    const startResizing = (e: React.MouseEvent) => {
        setIsResizing(true);
        e.preventDefault();
    };

    // Handlers
    const createNewChat = () => {
        const newSession = createSession();
        setSessions([newSession, ...sessions]);
        setActiveSessionId(newSession.id);
    };

    const deleteSession = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        const newSessions = sessions.filter(s => s.id !== id);
        setSessions(newSessions);
        
        // If we deleted the active session, switch to another or create new if empty
        if (activeSessionId === id) {
            if (newSessions.length > 0) {
                setActiveSessionId(newSessions[0].id);
            } else {
                // Should at least have one session
                const freshSession = createSession();
                setSessions([freshSession]);
                setActiveSessionId(freshSession.id);
            }
        }
    };

    const handleAgentChange = (newAgentId: string) => {
        if (!activeSession) return;
        
        // Update the session's current agent
        setSessions(prev => prev.map(s => 
            s.id === activeSession.id ? { ...s, agentId: newAgentId } : s
        ));
        
        // Optional: System message about handover
        const newAgent = agents.find(a => a.id === newAgentId);
        if (newAgent) {
            updateSessionMessages(activeSession.id, [
                ...activeSession.messages, 
                { 
                    role: 'assistant', 
                    content: `[System] Wechsel zu ${newAgent.name}...`,
                    agentId: newAgentId 
                }
            ]);
        }
    };

    const handleSendMessage = () => {
        if (!inputValue.trim() || !activeSession) return;

        const newUserMsg: Message = { role: 'user', content: inputValue };
        
        // Optimistic Update
        const updatedMessages = [...activeSession.messages, newUserMsg];
        updateSessionMessages(activeSession.id, updatedMessages);
        setInputValue("");

        // Call API
        (async () => {
            try {
                const res = await fetch('/api/agents', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        message: newUserMsg.content,
                        agentId: activeAgentId, // Use current selected agent
                        sessionId: activeSession.id,
                        context: { role: activeAgent.role }
                    })
                });

                if (!res.ok) {
                    const errData = await res.json().catch(() => ({}));
                    throw new Error(errData.response || `Server-Fehler: ${res.status}`);
                }

                const data = await res.json();
                const botMsg: Message = { 
                    role: 'assistant', 
                    content: data.response || "Keine Antwort vom Agenten erhalten.",
                    agentId: activeAgentId
                };
                updateSessionMessages(activeSession.id, [...updatedMessages, botMsg]);

                // Update Session Title if it's the first real user message
                if (activeSession.title === 'Neuer Chat') {
                    setSessions(prev => prev.map(s => 
                        s.id === activeSession.id ? { ...s, title: newUserMsg.content.substring(0, 25) + '...' } : s
                    ));
                }

            } catch (error: any) {
                console.error("Chat Error:", error);
                const errorMsg: Message = { role: 'assistant', content: `⚠️ ${error.message}` };
                updateSessionMessages(activeSession.id, [...updatedMessages, errorMsg]);
            }
        })();
    };

    const updateSessionMessages = (sessionId: string, newMessages: Message[]) => {
        setSessions(prev => prev.map(s => 
            s.id === sessionId ? { ...s, messages: newMessages } : s
        ));
    };

    return (
        <TileGuard tileKey="agents">
        <div className="h-[calc(100vh-3.5rem)] bg-[#020617] text-white flex overflow-hidden">
            
            {/* Resizable Sidebar */}
            <div 
                style={{ width: sidebarWidth }} 
                className="flex-shrink-0 bg-slate-950/50 border-r border-slate-800 flex flex-col relative"
            >
                {/* Sidebar Header */}
                <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Link href="/">
                            <Button variant="ghost" size="icon" className="-ml-2 text-slate-400 hover:text-white">
                                <ArrowLeft className="w-5 h-5" />
                            </Button>
                        </Link>
                        <span className="font-bold">Chats</span>
                    </div>
                    <Button onClick={createNewChat} size="sm" className="bg-blue-600 hover:bg-blue-500">
                        <Plus className="w-4 h-4 mr-1" /> Neu
                    </Button>
                </div>

                {/* Session List */}
                <ScrollArea className="flex-1">
                    <div className="p-2 space-y-1">
                        {sessions.map(session => {
                            const sAgent = agents.find(a => a.id === session.agentId);
                            return (
                                <div 
                                    key={session.id}
                                    onClick={() => setActiveSessionId(session.id)}
                                    className={`
                                        group flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all border border-transparent
                                        ${activeSessionId === session.id ? 'bg-slate-900 border-slate-800' : 'hover:bg-slate-900/50'}
                                    `}
                                >
                                    <div className={`w-8 h-8 rounded-md flex items-center justify-center bg-slate-950 border border-slate-800 text-lg`}>
                                        {sAgent?.icon || <span className="text-sm">🤖</span>}
                                    </div>
                                    <div className="flex-1 overflow-hidden">
                                        <div className={`truncate font-medium text-sm ${activeSessionId === session.id ? 'text-white' : 'text-slate-400'}`}>
                                            {session.title}
                                        </div>
                                        <div className="truncate text-xs text-slate-500">
                                            {session.messages[session.messages.length - 1]?.content.substring(0, 30)}...
                                        </div>
                                    </div>
                                    <Button 
                                        variant="ghost" 
                                        size="icon" 
                                        className="w-6 h-6 opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 hover:bg-red-500/10"
                                        onClick={(e) => deleteSession(e, session.id)}
                                    >
                                        <Trash2 className="w-3 h-3" />
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                </ScrollArea>

                <div
                    onMouseDown={startResizing}
                    className={`
                        absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-blue-500/50 transition-colors z-50
                        ${isResizing ? 'bg-blue-500' : 'bg-transparent'}
                    `}
                />
            </div>

            {/* Main Content */}
            <div className="flex-1 flex flex-col bg-[#020617] relative w-full h-full">
                
                {/* Header with Horizontal Agent List */}
                <div className="h-20 border-b border-slate-800 bg-slate-950/30 backdrop-blur-sm flex items-center justify-between px-6 z-10 shrink-0 gap-4 overflow-hidden">
                    
                    {/* Horizontal Agents */}
                    <ScrollArea className="flex-1 -my-2">
                        <div className="flex items-center gap-3 py-2">
                        {agents.map(agent => (
                            <button 
                                key={agent.id} 
                                onClick={() => handleAgentChange(agent.id)}
                                className={`
                                    flex items-center gap-2 px-3 py-2 rounded-lg border transition-all min-w-max
                                    ${activeAgentId === agent.id 
                                        ? `bg-slate-900 ${agent.borderColor} ${agent.color} border-opacity-100` 
                                        : 'bg-transparent border-transparent hover:bg-slate-900/50 text-slate-500'
                                    }
                                    border border-opacity-20
                                `}
                            >
                                <div className={`text-lg flex items-center justify-center ${activeAgentId !== agent.id && 'grayscale opacity-70'}`}>
                                    {agent.icon}
                                </div>
                                <div className="text-left">
                                    <div className={`text-sm font-semibold leading-none ${activeAgentId === agent.id ? 'text-white' : 'text-slate-400'}`}>
                                        {agent.name}
                                    </div>
                                    {activeAgentId === agent.id && (
                                        <div className="text-[10px] opacity-70 mt-0.5 font-light">
                                            {agent.role}
                                        </div>
                                    )}
                                </div>
                            </button>
                        ))}
                        </div>
                    </ScrollArea>

                    <div className="flex items-center gap-3 pl-4 border-l border-slate-800 ml-4">
                         <Link href="/settings?from=/agents">
                            <button className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/50 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 hover:border-slate-500 transition-all text-xs font-medium backdrop-blur-sm">
                                <Settings className="w-3.5 h-3.5" />
                                <span>Configure System</span>
                            </button>
                        </Link>
                        <Button variant="ghost" size="icon" onClick={() => setShowSettings(true)} className="hover:bg-slate-800 text-slate-400 hover:text-white" title="Agent Config">
                            <Bot className="w-5 h-5" />
                        </Button>
                    </div>
                </div>

                {/* Messages */}
                <ScrollArea className="flex-1 p-6">
                    <div className="max-w-4xl mx-auto space-y-6">
                        {activeSession?.messages.map((msg, idx) => {
                            // Find the specific agent for this message, or fallback (e.g. for old messages)
                            // If msg.agentId is present, use it. Otherwise fallback to current activeAgent (legacy behavior) OR maybe better: default to orchestrator?
                            // User wants history preserved. So if agentId is there, use it.
                            const msgAgent = msg.agentId ? agents.find(a => a.id === msg.agentId) : activeAgent;

                            return (
                                <div key={idx} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                                    
                                    {msg.role === 'assistant' && (
                                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center mt-1 flex-shrink-0 bg-slate-800 border border-slate-700`}>
                                                {msgAgent?.icon}
                                        </div>
                                    )}

                                    <div className={`
                                        p-4 rounded-2xl max-w-[80%] leading-relaxed shadow-md
                                        ${msg.role === 'user' 
                                            ? 'bg-blue-600 text-white rounded-tr-sm' 
                                            : 'bg-slate-800 border border-slate-700/50 text-slate-200 rounded-tl-sm'
                                        }
                                    `}>
                                        <ReactMarkdown 
                                            remarkPlugins={[remarkGfm]}
                                            components={{
                                                // Style basic elements to look good in dark mode
                                                p: ({node, ...props}) => <p className="mb-2 last:mb-0" {...props} />,
                                                ul: ({node, ...props}) => <ul className="list-disc pl-4 mb-2 space-y-1" {...props} />,
                                                ol: ({node, ...props}) => <ol className="list-decimal pl-4 mb-2 space-y-1" {...props} />,
                                                li: ({node, ...props}) => <li className="" {...props} />,
                                                a: ({node, ...props}) => <a className="text-blue-400 hover:underline" target="_blank" rel="noopener noreferrer" {...props} />,
                                                strong: ({node, ...props}) => <strong className="font-semibold text-white" {...props} />,
                                                code: ({node, inline, className, children, ...props}: any) => { // Type assertion for simple fix
                                                    return inline ? 
                                                        <code className="bg-slate-700/50 rounded px-1.5 py-0.5 text-xs font-mono text-blue-200" {...props}>{children}</code> :
                                                        <code className="block bg-slate-950/50 rounded-lg p-3 my-2 text-xs font-mono overflow-x-auto text-slate-300 border border-slate-800" {...props}>{children}</code>
                                                }
                                            }}
                                        >
                                            {msg.content}
                                        </ReactMarkdown>
                                    </div>
                                </div>
                            );
                        })}
                        <div ref={messagesEndRef} />
                    </div>
                </ScrollArea>

                {/* Input */}
                <div className="p-6 border-t border-slate-800 bg-slate-950/50 shrink-0">
                    <div className="max-w-4xl mx-auto relative group">
                        <Input 
                            value={inputValue}
                            onChange={(e) => setInputValue(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                            placeholder={`Nachricht an ${activeAgent.name}...`}
                            className="bg-slate-900/50 border-slate-700 text-slate-100 pl-4 pr-12 h-14 rounded-xl focus:ring-2 focus:ring-blue-500/50 transition-all"
                        />
                        <Button 
                            onClick={handleSendMessage}
                            size="icon" 
                            className="absolute right-2 top-2 h-10 w-10 bg-slate-800 hover:bg-blue-600 text-slate-400 hover:text-white rounded-lg transition-all"
                        >
                            <Send className="w-4 h-4" />
                        </Button>
                    </div>
                </div>

                {/* Settings Dialog */}
                <Dialog open={showSettings} onOpenChange={setShowSettings}>
                    <DialogContent className="bg-slate-900 border-slate-800 text-white sm:max-w-[425px]">
                        <DialogHeader>
                            <DialogTitle>Agent Konfiguration</DialogTitle>
                            <DialogDescription className="text-slate-400">
                                Einstellungen für {activeAgent?.name}.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="space-y-2">
                                <Label className="text-slate-200">Business Central API URL</Label>
                                <Input placeholder="https://api.businesscentral.dynamics.com/v2.0/..." className="bg-slate-950 border-slate-700" />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-slate-200">Auth Token / Client Secret</Label>
                                <Input type="password" placeholder="••••••••" className="bg-slate-950 border-slate-700" />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-slate-200">Environment</Label>
                                <Input placeholder="Production" className="bg-slate-950 border-slate-700" />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button onClick={() => setShowSettings(false)} className="bg-blue-600 hover:bg-blue-500 text-white">Speichern</Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

            </div>
        </div>
        </TileGuard>
    );
}
