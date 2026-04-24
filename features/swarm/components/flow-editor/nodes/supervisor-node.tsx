'use client';

import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { RefreshCcw, Shield, Zap, Settings, Crown } from 'lucide-react';

// ---------------------
// Node Data Type
// ---------------------

export interface SupervisorNodeData {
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
        is_supervisor: true;
        max_iterations: number;
    };
    // Live mode fields
    status?: string;
    current_task?: string;
    runtime_seconds?: number;
    current_iteration?: number;
    max_iterations?: number;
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
// SupervisorNode Component
// ---------------------

function SupervisorNodeComponent({ data, selected }: NodeProps) {
    const d = data as unknown as SupervisorNodeData;
    const status = STATUS_CONFIG[d.status ?? 'idle'] ?? STATUS_CONFIG.idle;
    const maxIter = d.max_iterations ?? d.config.max_iterations;
    const currentIter = d.current_iteration ?? 0;

    return (
        <div
            className={`
                w-[240px] rounded-xl overflow-hidden relative
                bg-[#151921] border-2 transition-all duration-200
                ${selected ? 'border-amber-300/70 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
                           : 'border-amber-400/40 shadow-[0_0_16px_rgba(251,191,36,0.2)] hover:border-amber-300/60'}
            `}
        >
            {/* Supervisor crown ribbon (inside, top-right) */}
            <div className="absolute top-2 right-2 z-10
                flex items-center gap-1 px-2 py-0.5 rounded-full
                bg-gradient-to-r from-amber-500 to-orange-500
                text-[9px] font-bold text-slate-900 uppercase tracking-widest
                shadow-[0_0_12px_rgba(251,191,36,0.5)]"
            >
                <Crown className="w-3 h-3" />
                Chef
            </div>
            {/* Target handle (input — forward flow comes from below) */}
            <Handle
                type="target"
                position={Position.Bottom}
                className="!w-3 !h-3 !bg-slate-500 !border-2 !border-[#151921] !-bottom-1.5"
                style={{ left: '30%' }}
            />

            {/* Gradient top stripe */}
            <div className={`h-1 w-full bg-gradient-to-r ${d.role_gradient}`} />

            {/* Loop icon (top-left, to leave room for Chef ribbon at top-right) */}
            <div className="absolute top-3 left-3">
                <RefreshCcw
                    className="w-4 h-4 text-slate-500"
                    style={{ color: d.role_color }}
                />
            </div>

            <div className="p-3 pt-7 space-y-2.5">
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

                {/* Iteration badge */}
                <div className="flex items-center gap-2">
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-slate-400 border border-white/5 flex items-center gap-1">
                        <RefreshCcw className="w-2.5 h-2.5" />
                        Iteration {currentIter}/{maxIter}
                    </span>
                </div>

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
                    <span className="text-[10px] text-slate-500" title="Supervisor">
                        <Shield className="w-3 h-3 inline" />
                    </span>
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
                    {d.runtime_seconds != null && d.runtime_seconds > 0 && (
                        <span className="text-[10px] text-slate-600 ml-auto">
                            {formatRuntime(d.runtime_seconds)}
                        </span>
                    )}
                </div>

                {/* Output handle labels */}
                <div className="flex justify-between text-[9px] pt-1">
                    <span className="text-emerald-400/70">↑ Approved</span>
                    <span className="text-red-400/70">↓ Rejected</span>
                </div>
            </div>

            {/* Source handle: Approved (top, terminal — flows upward out) */}
            <Handle
                type="source"
                position={Position.Top}
                id="approved"
                className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-[#151921] !-top-1.5"
            />

            {/* Source handle: Rejected (bottom, loops back down to worker) */}
            <Handle
                type="source"
                position={Position.Bottom}
                id="rejected"
                className="!w-3 !h-3 !bg-red-500 !border-2 !border-[#151921] !-bottom-1.5"
                style={{ left: '70%' }}
            />
        </div>
    );
}

export const SupervisorNode = memo(SupervisorNodeComponent);
SupervisorNode.displayName = 'SupervisorNode';
