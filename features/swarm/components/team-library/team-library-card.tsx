'use client';

import React from 'react';
import type { FlowTemplate } from '@/features/swarm/lib/types-v2';

/**
 * Migration 032 added category/icon_emoji columns to SwarmTeamTemplates,
 * but the FlowTemplate type in types-v2 hasn't been extended yet (V2→V3
 * type cleanup is M2d). Read the new fields via this loose extension type
 * so we stay forward-compatible without touching the shared type.
 */
type ExtendedTemplate = FlowTemplate & {
    category?: string | null;
    icon_emoji?: string | null;
};

export interface TeamLibraryCardProps {
    template: FlowTemplate;
    onClick: (template: FlowTemplate) => void;
}

/**
 * Single template card in the Team-Library grid.
 * Click → opens the detail drawer (parent-controlled).
 */
export function TeamLibraryCard({ template, onClick }: TeamLibraryCardProps) {
    const ext = template as ExtendedTemplate;
    const icon = ext.icon_emoji || '🤖';
    const category = ext.category ?? null;

    // flow_graph is already parsed by mapFlowTemplate (NVARCHAR(MAX) → FlowGraph object).
    const nodeCount = template.flow_graph?.nodes?.length ?? 0;
    const subtitle =
        nodeCount === 0
            ? 'Free-Form (1 Lead)'
            : nodeCount === 1
              ? '1 Rolle'
              : `${nodeCount} Rollen`;

    return (
        <button
            type="button"
            onClick={() => onClick(template)}
            className="group relative text-left overflow-hidden
                bg-[#151921] hover:bg-[#1a1d21]
                border border-[#2d3136] hover:border-white/20
                rounded-xl p-5 cursor-pointer
                transition-all duration-200 hover:scale-[1.01]"
        >
            {/* Top accent bar */}
            <div className="absolute top-0 left-0 right-0 h-px opacity-60 group-hover:opacity-100 transition-opacity bg-gradient-to-r from-purple-500 to-cyan-500" />

            {/* Top row: icon + optional category pill */}
            <div className="flex items-start justify-between mb-3">
                <span className="text-3xl leading-none">{icon}</span>
                {category && (
                    <span className="bg-white/5 text-[10px] px-2 py-0.5 rounded-full text-slate-300 uppercase tracking-wider">
                        {category}
                    </span>
                )}
            </div>

            {/* Title */}
            <h3 className="text-sm font-semibold text-slate-100 mb-1 truncate">
                {template.name}
            </h3>

            {/* Subtitle: role count */}
            <p className="text-[11px] font-mono mb-3 tracking-tight text-cyan-400">
                {subtitle}
            </p>

            {/* Description (clamped) */}
            {template.description && (
                <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                    {template.description}
                </p>
            )}
        </button>
    );
}
