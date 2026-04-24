'use client';

import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Shield, Zap, Settings } from 'lucide-react';

// ---------------------
// Node Data Type
// ---------------------

export interface AgentNodeData {
    label: string;
    role_id: string;
    role_name: string;
    role_color: string;
    role_gradient: string;
    role_icon_emoji: string | null;
    role_icon_url: string | null;
    skill_ids: string[];
    skill_names: string[];
    config: {
        can_spawn_agents?: boolean;
        can_adjust_effort?: boolean;
        effort_level?: string;
        is_supervisor?: boolean;
        max_iterations?: number;
    };
    // Live mode fields (optional)
    status?: string;
    current_task?: string;
    runtime_seconds?: number;
}

// ---------------------
// Status Config
// ---------------------

const STATUS_CONFIG: Record<string, { label: string; dot: string }> = {
    idle: { label: 'Idle', dot: 'bg-slate-400' },
    running: { label: 'Running', dot: 'bg-cyan-400 animate-pulse shadow-[0_0_8px_rgba(34,211,238,0.6)]' },
    done: { label: 'Done', dot: 'bg-emerald-400' },
    error: { label: 'Error', dot: 'bg-red-400' },
    blocked: { label: 'Blocked', dot: 'bg-amber-400 animate-pulse' },
};

// ---------------------
// Helpers
// ---------------------

function formatRuntime(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

// ---------------------
// AgentNode Component
// ---------------------

function AgentNodeComponent({ data, selected }: NodeProps) {
    const d = data as unknown as AgentNodeData;
    const status = STATUS_CONFIG[d.status ?? 'idle'] ?? STATUS_CONFIG.idle;

    return (
        <div
            className={`
                w-[240px] rounded-xl overflow-hidden
                bg-[#151921] border transition-all duration-200
                ${selected ? 'border-white/30 shadow-lg' : 'border-[#2d3136] hover:border-white/10'}
            `}
        >
            {/* Target handle (input — comes from below) */}
            <Handle
                type="target"
                position={Position.Bottom}
                className="!w-3 !h-3 !bg-slate-500 !border-2 !border-[#151921] !-bottom-1.5"
            />

            {/* Gradient top stripe */}
            <div className={`h-1 w-full bg-gradient-to-r ${d.role_gradient}`} />

            <div className="p-3 space-y-2.5">
                {/* Header: Role badge + Status */}
                <div className="flex items-center justify-between">
                    <span
                        className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded"
                        style={{
                            backgroundColor: `color-mix(in srgb, ${d.role_color} 20%, transparent)`,
                            color: d.role_color,
                        }}
                    >
                        {d.role_icon_emoji && <span className="mr-1">{d.role_icon_emoji}</span>}
                        {d.role_name}
                    </span>
                    <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${status.dot}`} />
                        <span className="text-[10px] text-slate-500">{status.label}</span>
                    </div>
                </div>

                {/* Node label */}
                <h4 className="text-sm font-semibold text-slate-200 leading-tight truncate">
                    {d.label}
                </h4>

                {/* Skill chips */}
                {d.skill_names.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                        {d.skill_names.map((skill) => (
                            <span
                                key={skill}
                                className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/5 text-slate-400 border border-white/5"
                            >
                                {skill}
                            </span>
                        ))}
                    </div>
                )}

                {/* Current task (live mode) */}
                {d.current_task && (
                    <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                        {d.current_task}
                    </p>
                )}

                {/* Config summary */}
                <div className="flex items-center gap-2 pt-1 border-t border-white/5">
                    {d.config.effort_level && (
                        <span className="flex items-center gap-0.5 text-[10px] text-slate-500">
                            <Zap className="w-3 h-3" />
                            {d.config.effort_level}
                        </span>
                    )}
                    {d.config.can_spawn_agents && (
                        <span className="text-[10px] text-slate-500" title="Can spawn agents">
                            <Settings className="w-3 h-3 inline" />
                        </span>
                    )}
                    {d.config.is_supervisor && (
                        <span className="text-[10px] text-slate-500" title="Supervisor">
                            <Shield className="w-3 h-3 inline" />
                        </span>
                    )}
                    {d.runtime_seconds != null && d.runtime_seconds > 0 && (
                        <span className="text-[10px] text-slate-600 ml-auto">
                            {formatRuntime(d.runtime_seconds)}
                        </span>
                    )}
                </div>
            </div>

            {/* Source handle (output — goes up to parent) */}
            <Handle
                type="source"
                position={Position.Top}
                className="!w-3 !h-3 !bg-slate-500 !border-2 !border-[#151921] !-top-1.5"
            />
        </div>
    );
}

export const AgentNode = memo(AgentNodeComponent);
AgentNode.displayName = 'AgentNode';
