'use client';

import React from 'react';
import type { SwarmMessage, SwarmAgentRole } from '@/features/swarm/lib/types';

interface LiveActivityFeedProps {
    messages: SwarmMessage[];
}

const ROLE_DOT: Record<SwarmAgentRole, string> = {
    coordinator: 'bg-purple-400',
    builder: 'bg-cyan-400',
    scout: 'bg-amber-400',
    reviewer: 'bg-emerald-400',
};

export function LiveActivityFeed({ messages }: LiveActivityFeedProps) {
    // Show last 20 messages in reverse chronological order
    const recentMessages = [...messages].reverse().slice(0, 20);

    return (
        <div className="h-10 border-t border-white/5 bg-slate-950/50 flex items-center px-4 overflow-hidden">
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-600 mr-4 shrink-0">
                Live Activity
            </span>
            <div className="flex-1 overflow-x-auto flex items-center gap-4 custom-scrollbar">
                {recentMessages.length === 0 ? (
                    <span className="text-[10px] text-slate-700 italic">Warte auf Agent-Aktivität...</span>
                ) : (
                    recentMessages.map(msg => {
                        const dot = msg.from_agent_role ? ROLE_DOT[msg.from_agent_role] : 'bg-blue-400';
                        return (
                            <div key={msg.id} className="flex items-center gap-1.5 shrink-0">
                                <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
                                <span className="text-[10px] text-slate-500 font-medium">
                                    {msg.from_agent_name || 'Operator'}
                                </span>
                                <span className="text-[10px] text-slate-600 max-w-xs truncate">
                                    {msg.content.slice(0, 80)}
                                </span>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
}
