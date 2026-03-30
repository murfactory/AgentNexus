'use client';

import React from 'react';
import type { SwarmAgent, SwarmAgentRole } from '@/features/swarm/lib/types';
import { SWARM_ROLES } from '@/features/swarm/lib/types';
import { MessageSquare } from 'lucide-react';

interface AgentCardProps {
    agent: SwarmAgent;
    onClick?: (agent: SwarmAgent) => void;
    compact?: boolean;
}

const STATUS_CONFIG: Record<string, { label: string; dot: string; text: string }> = {
    idle: { label: 'Idle', dot: 'bg-slate-400', text: 'text-slate-400' },
    running: { label: 'Running', dot: 'bg-cyan-400 animate-pulse shadow-[0_0_8px_rgba(34,211,238,0.6)]', text: 'text-cyan-400' },
    blocked: { label: 'Blocked', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-400' },
    done: { label: 'Done', dot: 'bg-emerald-400', text: 'text-emerald-400' },
    error: { label: 'Error', dot: 'bg-red-400', text: 'text-red-400' },
};

const ROLE_BORDER: Record<SwarmAgentRole, string> = {
    coordinator: 'border-purple-500/30 hover:border-purple-500/50',
    builder: 'border-cyan-500/30 hover:border-cyan-500/50',
    scout: 'border-amber-500/30 hover:border-amber-500/50',
    reviewer: 'border-emerald-500/30 hover:border-emerald-500/50',
};

const ROLE_BG: Record<SwarmAgentRole, string> = {
    coordinator: 'bg-purple-500/5',
    builder: 'bg-cyan-500/5',
    scout: 'bg-amber-500/5',
    reviewer: 'bg-emerald-500/5',
};

const ROLE_BADGE_BG: Record<SwarmAgentRole, string> = {
    coordinator: 'bg-purple-500/20 text-purple-300',
    builder: 'bg-cyan-500/20 text-cyan-300',
    scout: 'bg-amber-500/20 text-amber-300',
    reviewer: 'bg-emerald-500/20 text-emerald-300',
};

function formatRuntime(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

function timeSince(dateStr: string | null): string {
    if (!dateStr) return '–';
    const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
    if (diff < 5) return 'seen 0s';
    if (diff < 60) return `seen ${diff}s`;
    if (diff < 3600) return `seen ${Math.floor(diff / 60)}m`;
    return `quiet ${Math.floor(diff / 3600)}h`;
}

export function AgentCard({ agent, onClick, compact }: AgentCardProps) {
    const roleMeta = SWARM_ROLES[agent.role];
    const status = STATUS_CONFIG[agent.status] || STATUS_CONFIG.idle;

    return (
        <div
            onClick={() => onClick?.(agent)}
            className={`relative bg-[#151921] border rounded-xl overflow-hidden
                cursor-pointer transition-all duration-200 group
                ${ROLE_BORDER[agent.role]} ${ROLE_BG[agent.role]}
                hover:shadow-lg`}
        >
            {/* Gradient top stripe */}
            <div className={`h-1 w-full bg-gradient-to-r ${roleMeta.gradient}`} />

            <div className={compact ? 'p-3' : 'p-4'}>
                {/* Header: Role badge + message count */}
                <div className="flex items-center justify-between mb-2">
                    <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded ${ROLE_BADGE_BG[agent.role]}`}>
                        {roleMeta.label}
                    </span>
                    <span className="flex items-center gap-1 text-[10px] text-slate-500">
                        <MessageSquare className="w-3 h-3" />
                        {agent.message_count}
                    </span>
                </div>

                {/* Agent name */}
                <h4 className="text-sm font-semibold text-slate-200 mb-0.5">
                    {agent.agent_name}
                </h4>
                <p className="text-[10px] text-slate-600 uppercase tracking-wider mb-3">
                    SWARM AGENT
                </p>

                {/* Status line */}
                <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${status.dot}`} />
                        <span className={`text-xs font-medium ${status.text}`}>{status.label}</span>
                    </div>
                    <span className="text-[10px] text-slate-600">{timeSince(agent.last_activity)}</span>
                </div>

                {/* Current task / output */}
                <div className="min-h-[1.5rem] mb-2">
                    {agent.last_output ? (
                        <p className="text-[11px] text-slate-400 line-clamp-1 font-mono">
                            {agent.last_output}
                        </p>
                    ) : agent.current_task ? (
                        <p className="text-[11px] text-slate-400 line-clamp-1">
                            {agent.current_task}
                        </p>
                    ) : (
                        <p className="text-[11px] text-slate-600 italic">Waiting...</p>
                    )}
                </div>

                {/* Footer: files + runtime */}
                <div className="flex items-center justify-between text-[10px] text-slate-600 pt-2 border-t border-white/5">
                    {agent.assigned_files.length > 0 ? (
                        <span className="truncate max-w-[60%]">
                            {agent.assigned_files.length} files owned
                        </span>
                    ) : (
                        <span>no files</span>
                    )}
                    <span>runtime {formatRuntime(agent.runtime_seconds)}</span>
                </div>
            </div>
        </div>
    );
}
