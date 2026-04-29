'use client';

import React, { useState, useRef, useEffect } from 'react';
import type { SwarmMessage, SwarmAgent, SwarmAgentRole, SwarmMessageSeverity } from '@/features/swarm/lib/types';
import { SWARM_ROLES } from '@/features/swarm/lib/types';
import { Send, AlertTriangle, AlertCircle, CheckCircle, Info, Zap, Users, X } from 'lucide-react';

interface OperatorConsoleProps {
    messages: SwarmMessage[];
    agents: SwarmAgent[];
    onSendMessage: (content: string, toAgentId?: string) => void;
    focusedAgentId?: string | null;
    onFocusAgent?: (agentId: string | null) => void;
}

const SEVERITY_CONFIG: Record<SwarmMessageSeverity, { icon: React.ReactNode; bg: string; text: string; badge: string; border: string }> = {
    info: {
        icon: <Info className="w-3 h-3" />,
        bg: 'bg-slate-500/5',
        text: 'text-slate-400',
        badge: 'bg-slate-700 text-slate-300',
        border: 'border-l-slate-600',
    },
    warn: {
        icon: <AlertTriangle className="w-3 h-3" />,
        bg: 'bg-amber-500/5',
        text: 'text-amber-400',
        badge: 'bg-amber-900/50 text-amber-300',
        border: 'border-l-amber-500',
    },
    err: {
        icon: <AlertCircle className="w-3 h-3" />,
        bg: 'bg-red-500/5',
        text: 'text-red-400',
        badge: 'bg-red-900/50 text-red-300',
        border: 'border-l-red-500',
    },
    done: {
        icon: <CheckCircle className="w-3 h-3" />,
        bg: 'bg-emerald-500/5',
        text: 'text-emerald-400',
        badge: 'bg-emerald-900/50 text-emerald-300',
        border: 'border-l-emerald-500',
    },
};

const ROLE_COLORS: Record<SwarmAgentRole, { bg: string; text: string; dot: string; activeBg: string; activeBorder: string }> = {
    coordinator: { bg: 'bg-purple-500/10', text: 'text-purple-400', dot: 'bg-purple-400', activeBg: 'bg-purple-500/20', activeBorder: 'border-purple-500/50' },
    builder:     { bg: 'bg-cyan-500/10',   text: 'text-cyan-400',   dot: 'bg-cyan-400',   activeBg: 'bg-cyan-500/20',   activeBorder: 'border-cyan-500/50' },
    scout:       { bg: 'bg-amber-500/10',  text: 'text-amber-400',  dot: 'bg-amber-400',  activeBg: 'bg-amber-500/20',  activeBorder: 'border-amber-500/50' },
    reviewer:    { bg: 'bg-emerald-500/10', text: 'text-emerald-400', dot: 'bg-emerald-400', activeBg: 'bg-emerald-500/20', activeBorder: 'border-emerald-500/50' },
};

const STATUS_DOT: Record<string, string> = {
    idle: 'bg-slate-500',
    running: 'bg-cyan-400 animate-pulse',
    blocked: 'bg-amber-400',
    done: 'bg-emerald-400',
    error: 'bg-red-400',
};

export function OperatorConsole({ messages, agents, onSendMessage, focusedAgentId, onFocusAgent }: OperatorConsoleProps) {
    const [input, setInput] = useState('');
    const [targetAgent, setTargetAgent] = useState<string>('');
    const [severityFilter, setSeverityFilter] = useState<string>('all');
    const scrollRef = useRef<HTMLDivElement>(null);

    // Sync external focus
    useEffect(() => {
        if (focusedAgentId !== undefined) {
            setTargetAgent(focusedAgentId || '');
        }
    }, [focusedAgentId]);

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

    const selectTarget = (agentId: string) => {
        const newTarget = targetAgent === agentId ? '' : agentId;
        setTargetAgent(newTarget);
        onFocusAgent?.(newTarget || null);
    };

    const filteredMessages = messages.filter(m => {
        if (severityFilter !== 'all' && m.severity !== severityFilter) return false;
        return true;
    });

    const counts = messages.reduce((acc, m) => {
        acc[m.severity] = (acc[m.severity] || 0) + 1;
        return acc;
    }, {} as Record<string, number>);

    const formatTime = (dateStr: string) => {
        return new Date(dateStr).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    const targetAgentObj = agents.find(a => a.id === targetAgent);

    return (
        <div className="flex flex-col h-full bg-[#0D1526] border-l border-white/5">
            {/* Header */}
            <div className="px-5 py-4 border-b border-white/5">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-base font-bold uppercase tracking-widest text-slate-200 flex items-center gap-2">
                        <Zap className="w-5 h-5 text-cyan-400" />
                        Operator Console
                    </h3>
                    <span className="text-sm text-slate-500">{messages.length} msgs</span>
                </div>

                {/* Gesprächspartner wählen */}
                <label className="block text-sm uppercase tracking-wider font-medium text-slate-400 mb-2">
                    Gesprächspartner
                </label>
                <div className="flex items-center gap-1.5 flex-wrap mb-3">
                    <button
                        onClick={() => { setTargetAgent(''); onFocusAgent?.(null); }}
                        className={`flex items-center gap-2 text-sm px-3 py-2 rounded-full font-medium transition-all border
                            ${!targetAgent
                                ? 'bg-slate-600/40 text-white border-slate-500/60'
                                : 'bg-slate-800/30 text-slate-400 border-transparent hover:text-slate-200 hover:border-slate-700'
                            }`}
                    >
                        <Users className="w-3.5 h-3.5" />
                        Alle (Broadcast)
                    </button>
                    {agents.map(a => {
                        const rc = ROLE_COLORS[a.role] ?? { bg: 'bg-slate-800/40', text: 'text-cyan-300', dot: 'bg-cyan-400', activeBg: 'bg-cyan-500/20', activeBorder: 'border-cyan-500/40' };
                        const isSelected = targetAgent === a.id;
                        const statusDot = STATUS_DOT[a.status] || 'bg-slate-500';
                        return (
                            <button
                                key={a.id}
                                onClick={() => selectTarget(a.id)}
                                title={`Direkt an ${a.agent_name} (${a.role}) senden`}
                                className={`flex items-center gap-2 text-sm px-3 py-2 rounded-full font-medium transition-all border
                                    ${isSelected
                                        ? `${rc.activeBg} ${rc.text} ${rc.activeBorder}`
                                        : `bg-slate-800/30 text-slate-400 border-transparent hover:text-slate-200 hover:border-slate-700`
                                    }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${statusDot}`} />
                                {a.agent_name}
                            </button>
                        );
                    })}
                </div>

                {/* Severity filter pills */}
                <div className="flex items-center gap-1 flex-wrap">
                    {(['all', 'info', 'warn', 'err', 'done'] as const).map(sev => (
                        <button
                            key={sev}
                            onClick={() => setSeverityFilter(sev)}
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium transition-colors
                                ${severityFilter === sev
                                    ? sev === 'all'
                                        ? 'bg-slate-600 text-white'
                                        : SEVERITY_CONFIG[sev as SwarmMessageSeverity]?.badge || ''
                                    : 'bg-slate-800/50 text-slate-600 hover:text-slate-400'
                                }`}
                        >
                            {sev === 'all' ? `All ${messages.length}` : `${sev.toUpperCase()} ${counts[sev] || 0}`}
                        </button>
                    ))}
                </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5 custom-scrollbar">
                {filteredMessages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-slate-600 gap-2">
                        <div className="w-8 h-8 rounded-full bg-slate-800/50 flex items-center justify-center">
                            <Zap className="w-4 h-4 text-slate-700" />
                        </div>
                        <span className="text-sm">Warte auf Agent-Aktivität...</span>
                    </div>
                ) : (
                    filteredMessages.map((msg, i) => {
                        const sev = SEVERITY_CONFIG[msg.severity] || SEVERITY_CONFIG.info;
                        const isUser = !msg.from_agent_id;
                        const roleColor = msg.from_agent_role ? ROLE_COLORS[msg.from_agent_role] : null;
                        const prevMsg = i > 0 ? filteredMessages[i - 1] : null;
                        const isSameSender = prevMsg?.from_agent_id === msg.from_agent_id;

                        return (
                            <div
                                key={msg.id}
                                className={`rounded-lg px-3 border-l-2 transition-colors
                                    ${sev.border} ${isUser ? 'bg-blue-500/5 py-2 ml-4' : `${sev.bg} py-1.5`}
                                    ${!isSameSender ? 'mt-2' : 'mt-0.5'}`}
                            >
                                {/* Sender header (collapse for same sender) */}
                                {!isSameSender && (
                                    <div className="flex items-center gap-1.5 mb-1">
                                        {roleColor && (
                                            <span className={`w-1.5 h-1.5 rounded-full ${roleColor.dot}`} />
                                        )}
                                        {isUser && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                                        )}
                                        <span className={`text-sm font-semibold ${isUser ? 'text-blue-300' : 'text-slate-300'}`}>
                                            {isUser ? 'You (Operator)' : (msg.from_agent_name || 'System')}
                                        </span>
                                        {msg.to_agent_name && (
                                            <span className="text-xs text-slate-500">
                                                → {msg.to_agent_name}
                                            </span>
                                        )}
                                        {!msg.to_agent_id && msg.from_agent_id && (
                                            <span className="text-xs text-slate-500 bg-slate-800/50 px-1.5 py-0.5 rounded">@all</span>
                                        )}
                                        <span className="ml-auto text-xs text-slate-600">
                                            {formatTime(msg.created_at)}
                                        </span>
                                    </div>
                                )}
                                {/* Content */}
                                <p className={`text-sm leading-relaxed whitespace-pre-wrap break-words
                                    ${isUser ? 'text-blue-200/90' : 'text-slate-300'}`}>
                                    {msg.content}
                                </p>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Input area */}
            <div className="px-3 py-3 border-t border-white/5 bg-slate-950/50">
                {/* Active target indicator */}
                {targetAgent && targetAgentObj && (() => {
                    // V3-Fallback: V3-Agents haben role='agent' (nicht in V1-Map). Defaultet auf cyan-grau.
                    const tc = ROLE_COLORS[targetAgentObj.role] ?? { bg: 'bg-slate-800/40', text: 'text-cyan-300', dot: 'bg-cyan-400', activeBg: 'bg-slate-800/40', activeBorder: 'border-slate-600/40' };
                    return (
                    <div className={`flex items-center gap-2 mb-2 px-3 py-2 rounded-lg border ${tc.activeBg} ${tc.activeBorder}`}>
                        <span className={`w-2 h-2 rounded-full ${tc.dot}`} />
                        <span className={`text-xs font-semibold ${tc.text}`}>
                            Direktnachricht an {targetAgentObj.agent_name}
                        </span>
                        <button
                            onClick={() => { setTargetAgent(''); onFocusAgent?.(null); }}
                            title="Zurück zu Broadcast"
                            className="ml-auto p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    );
                })()}
                {!targetAgent && (
                    <div className="flex items-center gap-2 mb-2 px-3 py-2 rounded-lg bg-slate-800/30 border border-slate-700/40">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs text-slate-400">Broadcast an alle Agents (alle sehen die Nachricht)</span>
                    </div>
                )}

                <div className="flex gap-2 items-stretch">
                    <textarea
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={targetAgentObj
                            ? `Nachricht an ${targetAgentObj.agent_name}…  (Enter = senden, Shift+Enter = neue Zeile)`
                            : 'Nachricht an alle Agents…  (Enter = senden, Shift+Enter = neue Zeile)'}
                        rows={4}
                        className="flex-1 bg-[#151921] border border-[#2d3136] rounded-lg px-4 py-3 text-base text-slate-100
                            placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50 transition-colors
                            resize-none min-h-[110px] max-h-[260px] leading-relaxed"
                    />
                    <button
                        onClick={handleSend}
                        disabled={!input.trim()}
                        title="Senden (Enter)"
                        className="px-5 py-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-base
                            flex items-center gap-2
                            disabled:opacity-30 disabled:cursor-not-allowed transition-colors
                            shadow-lg shadow-cyan-900/30"
                    >
                        <Send className="w-4 h-4" />
                        Senden
                    </button>
                </div>
            </div>
        </div>
    );
}
