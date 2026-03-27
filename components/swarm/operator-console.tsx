'use client';

import React, { useState, useRef, useEffect } from 'react';
import type { SwarmMessage, SwarmAgent, SwarmAgentRole, SwarmMessageSeverity } from '@/lib/swarm/types';
import { SWARM_ROLES } from '@/lib/swarm/types';
import { Send, Filter, AlertTriangle, AlertCircle, CheckCircle, Info, Zap } from 'lucide-react';

interface OperatorConsoleProps {
    messages: SwarmMessage[];
    agents: SwarmAgent[];
    onSendMessage: (content: string, toAgentId?: string) => void;
}

const SEVERITY_CONFIG: Record<SwarmMessageSeverity, { icon: React.ReactNode; bg: string; text: string; badge: string }> = {
    info: {
        icon: <Info className="w-3 h-3" />,
        bg: 'bg-slate-500/10',
        text: 'text-slate-400',
        badge: 'bg-slate-700 text-slate-300',
    },
    warn: {
        icon: <AlertTriangle className="w-3 h-3" />,
        bg: 'bg-amber-500/10',
        text: 'text-amber-400',
        badge: 'bg-amber-900/50 text-amber-300',
    },
    err: {
        icon: <AlertCircle className="w-3 h-3" />,
        bg: 'bg-red-500/10',
        text: 'text-red-400',
        badge: 'bg-red-900/50 text-red-300',
    },
    done: {
        icon: <CheckCircle className="w-3 h-3" />,
        bg: 'bg-emerald-500/10',
        text: 'text-emerald-400',
        badge: 'bg-emerald-900/50 text-emerald-300',
    },
};

const ROLE_DOT: Record<SwarmAgentRole, string> = {
    coordinator: 'bg-purple-400',
    builder: 'bg-cyan-400',
    scout: 'bg-amber-400',
    reviewer: 'bg-emerald-400',
};

export function OperatorConsole({ messages, agents, onSendMessage }: OperatorConsoleProps) {
    const [input, setInput] = useState('');
    const [targetAgent, setTargetAgent] = useState<string>('');
    const [severityFilter, setSeverityFilter] = useState<string>('all');
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    const handleSend = () => {
        if (!input.trim()) return;
        onSendMessage(input.trim(), targetAgent || undefined);
        setInput('');
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const filteredMessages = messages.filter(m => {
        if (severityFilter !== 'all' && m.severity !== severityFilter) return false;
        return true;
    });

    // Count by severity
    const counts = messages.reduce((acc, m) => {
        acc[m.severity] = (acc[m.severity] || 0) + 1;
        return acc;
    }, {} as Record<string, number>);

    const formatTime = (dateStr: string) => {
        return new Date(dateStr).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    return (
        <div className="flex flex-col h-full bg-[#0D1526] border-l border-white/5">
            {/* Header */}
            <div className="px-4 py-3 border-b border-white/5">
                <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300 flex items-center gap-2">
                        <Zap className="w-3.5 h-3.5 text-cyan-400" />
                        Operator View
                    </h3>
                </div>

                {/* Severity filter pills */}
                <div className="flex items-center gap-1.5 flex-wrap">
                    {(['all', 'info', 'warn', 'err', 'done'] as const).map(sev => (
                        <button
                            key={sev}
                            onClick={() => setSeverityFilter(sev)}
                            className={`text-[10px] px-2 py-0.5 rounded-full font-medium transition-colors
                                ${severityFilter === sev
                                    ? sev === 'all'
                                        ? 'bg-slate-600 text-white'
                                        : SEVERITY_CONFIG[sev as SwarmMessageSeverity]?.badge || ''
                                    : 'bg-slate-800/50 text-slate-500 hover:text-slate-300'
                                }`}
                        >
                            {sev === 'all' ? `All (${messages.length})` : `${sev.toUpperCase()} ${counts[sev] || 0}`}
                        </button>
                    ))}
                </div>
            </div>

            {/* Console label */}
            <div className="px-4 py-2 border-b border-white/5 bg-slate-950/30">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    Operator Console
                </span>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-1 custom-scrollbar">
                {filteredMessages.length === 0 ? (
                    <div className="flex items-center justify-center h-full text-slate-600 text-xs">
                        Keine Nachrichten
                    </div>
                ) : (
                    filteredMessages.map((msg) => {
                        const sev = SEVERITY_CONFIG[msg.severity] || SEVERITY_CONFIG.info;
                        const isUser = !msg.from_agent_id;
                        const roleDot = msg.from_agent_role ? ROLE_DOT[msg.from_agent_role] : 'bg-blue-400';

                        return (
                            <div key={msg.id} className={`rounded-lg px-3 py-2 ${sev.bg} transition-colors`}>
                                {/* Sender + severity + time */}
                                <div className="flex items-center gap-2 mb-1">
                                    <span className={`w-1.5 h-1.5 rounded-full ${roleDot}`} />
                                    <span className="text-[11px] font-medium text-slate-300">
                                        {isUser ? 'Operator' : (msg.from_agent_name || 'System')}
                                    </span>
                                    {msg.to_agent_name && (
                                        <span className="text-[10px] text-slate-600">
                                            → {msg.to_agent_name}
                                        </span>
                                    )}
                                    {!msg.to_agent_id && msg.from_agent_id && (
                                        <span className="text-[10px] text-slate-600">@all</span>
                                    )}
                                    <span className={`text-[9px] px-1.5 py-0 rounded font-bold uppercase ${sev.badge}`}>
                                        {msg.severity}
                                    </span>
                                    <span className="text-[9px] text-slate-600 ml-auto">
                                        {formatTime(msg.created_at)}
                                    </span>
                                </div>
                                {/* Content */}
                                <p className="text-[11px] text-slate-400 leading-relaxed whitespace-pre-wrap break-words">
                                    {msg.content}
                                </p>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Input area */}
            <div className="px-3 py-3 border-t border-white/5 bg-slate-950/30">
                {/* Target selector */}
                <div className="flex items-center gap-2 mb-2">
                    <span className="text-[10px] text-slate-600">TO:</span>
                    <select
                        value={targetAgent}
                        onChange={e => setTargetAgent(e.target.value)}
                        className="text-[10px] bg-slate-800/50 border border-white/5 rounded px-2 py-1 text-slate-300
                            focus:outline-none focus:border-cyan-500/30"
                    >
                        <option value="">All Agents</option>
                        {agents.map(a => (
                            <option key={a.id} value={a.id}>
                                {SWARM_ROLES[a.role]?.icon} {a.agent_name}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="flex gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Send a message to agents..."
                        className="flex-1 bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2 text-xs text-slate-200
                            placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/30 transition-colors"
                    />
                    <button
                        onClick={handleSend}
                        disabled={!input.trim()}
                        className="p-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white
                            disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                        <Send className="w-4 h-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}

