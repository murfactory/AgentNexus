'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import type {
    CommChannel,
    SwarmMessageV2,
    SwarmAgentV2,
    SwarmMessageSeverity,
} from '@/features/swarm/lib/types-v2';
import {
    Hash,
    Send,
    MessageSquare,
    AlertTriangle,
    AlertCircle,
    CheckCircle,
    Info,
} from 'lucide-react';

// ---------------------
// Props
// ---------------------

interface ChannelsPanelProps {
    channels: CommChannel[];
    messages: SwarmMessageV2[];
    agents: SwarmAgentV2[];
    onSendToChannel: (channelId: string, content: string) => void;
}

// ---------------------
// Severity config (same as OperatorConsole)
// ---------------------

const SEVERITY_CONFIG: Record<
    SwarmMessageSeverity,
    { icon: React.ReactNode; bg: string; text: string; border: string }
> = {
    info: {
        icon: <Info className="w-3 h-3" />,
        bg: 'bg-slate-500/5',
        text: 'text-slate-400',
        border: 'border-l-slate-600',
    },
    warn: {
        icon: <AlertTriangle className="w-3 h-3" />,
        bg: 'bg-amber-500/5',
        text: 'text-amber-400',
        border: 'border-l-amber-500',
    },
    err: {
        icon: <AlertCircle className="w-3 h-3" />,
        bg: 'bg-red-500/5',
        text: 'text-red-400',
        border: 'border-l-red-500',
    },
    done: {
        icon: <CheckCircle className="w-3 h-3" />,
        bg: 'bg-emerald-500/5',
        text: 'text-emerald-400',
        border: 'border-l-emerald-500',
    },
};

// ---------------------
// Helper
// ---------------------

function formatTime(dateStr: string) {
    return new Date(dateStr).toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
}

// ---------------------
// Component
// ---------------------

export function ChannelsPanel({
    channels,
    messages,
    agents,
    onSendToChannel,
}: ChannelsPanelProps) {
    const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
    const [input, setInput] = useState('');
    const scrollRef = useRef<HTMLDivElement>(null);

    // Build agent lookup for display names / colors
    const agentMap = useMemo(() => {
        const map = new Map<string, SwarmAgentV2>();
        agents.forEach(a => map.set(a.id, a));
        return map;
    }, [agents]);

    // Filter channel messages
    const channelMessages = useMemo(() => {
        const filtered = messages.filter(m => m.message_type === 'channel');
        if (selectedChannelId) {
            return filtered.filter(m => m.channel_id === selectedChannelId);
        }
        return filtered;
    }, [messages, selectedChannelId]);

    // Auto-scroll when new messages arrive
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [channelMessages]);

    const selectedChannel = channels.find(c => c.id === selectedChannelId) ?? null;

    const handleSend = () => {
        if (!input.trim() || !selectedChannelId) return;
        onSendToChannel(selectedChannelId, input.trim());
        setInput('');
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    // ---------------------
    // Empty state
    // ---------------------
    if (channels.length === 0) {
        return (
            <div className="flex flex-col h-full bg-[#0D1526] items-center justify-center text-slate-600 gap-3 px-6">
                <div className="w-10 h-10 rounded-full bg-slate-800/50 flex items-center justify-center">
                    <Hash className="w-5 h-5 text-slate-700" />
                </div>
                <span className="text-xs text-center leading-relaxed">
                    Noch keine Channels — Agents erstellen Channels automatisch.
                </span>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full bg-[#0D1526]">
            {/* ---- Channel pills (horizontal scroll) ---- */}
            <div className="px-3 py-3 border-b border-white/5">
                <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1">
                    {/* All Channels */}
                    <button
                        onClick={() => setSelectedChannelId(null)}
                        className={`shrink-0 flex items-center gap-1.5 text-[10px] px-2.5 py-1 rounded-full font-medium transition-all border
                            ${!selectedChannelId
                                ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
                                : 'bg-slate-800/30 text-slate-500 border-transparent hover:text-slate-300 hover:border-slate-700'
                            }`}
                    >
                        <MessageSquare className="w-3 h-3" />
                        Alle Channels
                    </button>

                    {channels.map(ch => {
                        const isSelected = selectedChannelId === ch.id;
                        return (
                            <button
                                key={ch.id}
                                onClick={() => setSelectedChannelId(ch.id)}
                                className={`shrink-0 flex items-center gap-1.5 text-[10px] px-2.5 py-1 rounded-full font-medium transition-all border
                                    ${isSelected
                                        ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
                                        : 'bg-slate-800/30 text-slate-500 border-transparent hover:text-slate-300 hover:border-slate-700'
                                    }`}
                            >
                                <Hash className="w-3 h-3" />
                                {ch.name}
                                {ch.subscriber_count != null && (
                                    <span className="text-[8px] bg-slate-700/60 text-slate-400 px-1 py-px rounded-full">
                                        {ch.subscriber_count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* ---- Message list ---- */}
            <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5 custom-scrollbar"
            >
                {channelMessages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-slate-600 gap-2">
                        <div className="w-8 h-8 rounded-full bg-slate-800/50 flex items-center justify-center">
                            <Hash className="w-4 h-4 text-slate-700" />
                        </div>
                        <span className="text-[10px]">
                            {selectedChannel
                                ? `Keine Nachrichten in #${selectedChannel.name}`
                                : 'Keine Channel-Nachrichten'}
                        </span>
                    </div>
                ) : (
                    channelMessages.map((msg, i) => {
                        const sev = SEVERITY_CONFIG[msg.severity] || SEVERITY_CONFIG.info;
                        const isUser = !msg.from_agent_id;
                        const agent = msg.from_agent_id
                            ? agentMap.get(msg.from_agent_id)
                            : null;
                        const prevMsg = i > 0 ? channelMessages[i - 1] : null;
                        const isSameSender =
                            prevMsg?.from_agent_id === msg.from_agent_id &&
                            prevMsg?.channel_id === msg.channel_id;

                        return (
                            <div
                                key={msg.id}
                                className={`rounded-lg px-3 border-l-2 transition-colors
                                    ${sev.border} ${isUser ? 'bg-blue-500/5 py-2 ml-4' : `${sev.bg} py-1.5`}
                                    ${!isSameSender ? 'mt-2' : 'mt-0.5'}`}
                            >
                                {!isSameSender && (
                                    <div className="flex items-center gap-1.5 mb-1">
                                        {agent?.role_color && (
                                            <span
                                                className="w-1.5 h-1.5 rounded-full"
                                                style={{ backgroundColor: agent.role_color }}
                                            />
                                        )}
                                        {isUser && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                                        )}
                                        <span
                                            className={`text-[10px] font-semibold ${
                                                isUser ? 'text-blue-300' : 'text-slate-300'
                                            }`}
                                        >
                                            {isUser
                                                ? 'You (Operator)'
                                                : msg.from_agent_name || 'System'}
                                        </span>
                                        {/* Channel badge */}
                                        {msg.channel_name && (
                                            <span className="text-[9px] text-cyan-600 bg-cyan-900/20 px-1.5 rounded flex items-center gap-0.5">
                                                <Hash className="w-2 h-2" />
                                                {msg.channel_name}
                                            </span>
                                        )}
                                        <span className="ml-auto text-[8px] text-slate-700">
                                            {formatTime(msg.created_at)}
                                        </span>
                                    </div>
                                )}
                                <p
                                    className={`text-[11px] leading-relaxed whitespace-pre-wrap break-words
                                        ${isUser ? 'text-blue-200/80' : 'text-slate-400'}`}
                                >
                                    {msg.content}
                                </p>
                            </div>
                        );
                    })
                )}
            </div>

            {/* ---- Input area ---- */}
            <div className="px-3 py-3 border-t border-white/5 bg-slate-950/50">
                {selectedChannel ? (
                    <div className="flex items-center gap-2 mb-2 px-2 py-1.5 rounded-lg bg-cyan-500/5 border border-cyan-500/20">
                        <Hash className="w-3 h-3 text-cyan-500" />
                        <span className="text-[10px] font-semibold text-cyan-400">
                            #{selectedChannel.name}
                        </span>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 mb-2 px-2 py-1.5 rounded-lg bg-slate-800/20 border border-slate-700/30">
                        <MessageSquare className="w-3 h-3 text-slate-600" />
                        <span className="text-[10px] text-slate-600">
                            Channel auswählen um zu senden
                        </span>
                    </div>
                )}

                <div className="flex gap-2">
                    <textarea
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        disabled={!selectedChannelId}
                        placeholder={
                            selectedChannel
                                ? `Nachricht an #${selectedChannel.name}...`
                                : 'Channel auswählen...'
                        }
                        rows={1}
                        className="flex-1 bg-[#1a1d21] border border-[#2d3136] rounded-lg px-3 py-2 text-xs text-slate-200
                            placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/30 transition-colors
                            resize-none min-h-[36px] max-h-[80px] disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{ fieldSizing: 'content' } as React.CSSProperties}
                    />
                    <button
                        onClick={handleSend}
                        disabled={!input.trim() || !selectedChannelId}
                        className="p-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white self-end
                            disabled:opacity-30 disabled:cursor-not-allowed transition-colors
                            shadow-lg shadow-cyan-900/20"
                    >
                        <Send className="w-4 h-4" />
                    </button>
                </div>
            </div>
        </div>
    );
}
