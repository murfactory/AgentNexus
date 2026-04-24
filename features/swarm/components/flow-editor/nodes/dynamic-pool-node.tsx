'use client';

import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Layers } from 'lucide-react';

// ---------------------
// Node Data Type
// ---------------------

export interface DynamicPoolNodeData {
    label: string;
    role_id: string;
    role_name: string;
    role_color: string;
    role_gradient: string;
    config: {
        max_instances: number;
        allowed_role_ids: string[];
    };
    allowed_role_names: string[];
    // Live mode
    spawned_agents?: Array<{
        id: string;
        name: string;
        status: string;
        current_task: string | null;
    }>;
}

// ---------------------
// Status dot helper
// ---------------------

const STATUS_DOT: Record<string, string> = {
    idle: 'bg-slate-400',
    running: 'bg-cyan-400 animate-pulse',
    done: 'bg-emerald-400',
    error: 'bg-red-400',
    blocked: 'bg-amber-400',
};

// ---------------------
// DynamicPoolNode Component
// ---------------------

function DynamicPoolNodeComponent({ data, selected }: NodeProps) {
    const d = data as unknown as DynamicPoolNodeData;
    const spawnedCount = d.spawned_agents?.length ?? 0;

    return (
        <div
            className={`
                w-[300px] min-h-[200px] rounded-xl overflow-hidden
                bg-[#151921]/60 backdrop-blur-sm
                border-2 border-dashed transition-all duration-200
                ${selected ? 'shadow-lg' : ''}
            `}
            style={{
                borderColor: selected
                    ? d.role_color
                    : `color-mix(in srgb, ${d.role_color} 40%, transparent)`,
            }}
        >
            {/* Target handle (input — forward flow from below) */}
            <Handle
                type="target"
                position={Position.Bottom}
                className="!w-3 !h-3 !bg-slate-500 !border-2 !border-[#0B1120] !-bottom-1.5"
            />

            {/* Header */}
            <div className="px-3 pt-3 pb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-slate-400" />
                    <span className="text-xs font-semibold text-slate-300">
                        {d.label || 'Dynamic Pool'}
                    </span>
                </div>
                <span
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                    style={{
                        backgroundColor: `color-mix(in srgb, ${d.role_color} 20%, transparent)`,
                        color: d.role_color,
                    }}
                >
                    max {d.config.max_instances}
                </span>
            </div>

            {/* Allowed role pills */}
            {d.allowed_role_names.length > 0 && (
                <div className="px-3 pb-2 flex flex-wrap gap-1">
                    {d.allowed_role_names.map((name) => (
                        <span
                            key={name}
                            className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/5 text-slate-400 border border-white/5"
                        >
                            {name}
                        </span>
                    ))}
                </div>
            )}

            {/* Spawned agents (live mode) */}
            <div className="px-3 pb-3 space-y-1.5 min-h-[80px]">
                {spawnedCount > 0 ? (
                    d.spawned_agents!.map((agent) => (
                        <div
                            key={agent.id}
                            className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[#0B1120]/60 border border-white/5"
                        >
                            <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${STATUS_DOT[agent.status] ?? STATUS_DOT.idle}`} />
                            <span className="text-[10px] text-slate-300 font-medium truncate">
                                {agent.name}
                            </span>
                            {agent.current_task && (
                                <span className="text-[9px] text-slate-500 truncate ml-auto max-w-[120px]">
                                    {agent.current_task}
                                </span>
                            )}
                        </div>
                    ))
                ) : (
                    <div className="flex items-center justify-center h-[80px]">
                        <span className="text-[10px] text-slate-600 italic">
                            No agents spawned yet
                        </span>
                    </div>
                )}
            </div>

            {/* Footer: spawn count */}
            {spawnedCount > 0 && (
                <div className="px-3 pb-2 border-t border-white/5 pt-2">
                    <span className="text-[10px] text-slate-500">
                        {spawnedCount} / {d.config.max_instances} instances
                    </span>
                </div>
            )}

            {/* Source handle (output — goes up to parent) */}
            <Handle
                type="source"
                position={Position.Top}
                className="!w-3 !h-3 !bg-slate-500 !border-2 !border-[#0B1120] !-top-1.5"
            />
        </div>
    );
}

export const DynamicPoolNode = memo(DynamicPoolNodeComponent);
DynamicPoolNode.displayName = 'DynamicPoolNode';
