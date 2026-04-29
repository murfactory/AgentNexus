'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
    ReactFlow,
    Background,
    ReactFlowProvider,
    type Node,
    type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { nodeTypes } from '../flow-editor/nodes';
import { edgeTypes } from '../flow-editor/edges';
import type { FlowTemplate, AgentRole } from '@/features/swarm/lib/types-v2';

/**
 * Migration 032 added icon_emoji to SwarmTeamTemplates;
 * read it via this loose extension type until M2d aligns the FlowTemplate type.
 */
type ExtendedTemplate = FlowTemplate & {
    icon_emoji?: string | null;
};

export interface TeamLibraryDetailDrawerProps {
    template: FlowTemplate | null; // null = closed
    onClose: () => void;
    onUseTemplate: (templateId: string, mission: string) => void;
}

const MIN_MISSION_LENGTH = 10;

/**
 * Right-side drawer with full description, role list and a read-only mini
 * ReactFlow preview of the template's flow_graph.
 *
 * Lazy-fetches /api/swarm/roles on first open and caches it in state so
 * subsequent opens don't re-fetch.
 */
export function TeamLibraryDetailDrawer({
    template,
    onClose,
    onUseTemplate,
}: TeamLibraryDetailDrawerProps) {
    const [roles, setRoles] = useState<AgentRole[] | null>(null);
    const [rolesLoading, setRolesLoading] = useState(false);
    const [rolesError, setRolesError] = useState<string | null>(null);
    const [mission, setMission] = useState('');

    // Reset mission whenever a different template is opened.
    useEffect(() => {
        setMission('');
    }, [template?.id]);

    // Lazy-fetch roles the first time the drawer opens.
    useEffect(() => {
        if (!template) return;
        if (roles !== null || rolesLoading) return;

        let cancelled = false;
        setRolesLoading(true);
        setRolesError(null);

        fetch('/api/swarm/roles')
            .then(async (res) => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then((data) => {
                if (cancelled) return;
                setRoles(data.roles ?? []);
            })
            .catch((err) => {
                if (cancelled) return;
                setRolesError(err instanceof Error ? err.message : 'Failed to load roles');
            })
            .finally(() => {
                if (cancelled) return;
                setRolesLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [template, roles, rolesLoading]);

    // Build ReactFlow nodes/edges from the template's flow_graph (read-only).
    const { rfNodes, rfEdges } = useMemo(() => {
        if (!template?.flow_graph) return { rfNodes: [] as Node[], rfEdges: [] as Edge[] };
        const graph = template.flow_graph;
        const lookup = roles ?? [];

        const nodes: Node[] = graph.nodes.map((fn) => {
            const role = lookup.find((r) => r.id === fn.role_id);
            const isSupervisor =
                fn.config?.is_supervisor || role?.permissions?.can_spawn_agents;
            const isDynamicPool =
                fn.config?.dynamic_pool || fn.type === 'dynamic_pool';

            let nodeType: string = 'agent';
            if (isDynamicPool) nodeType = 'dynamic_pool';
            else if (isSupervisor) nodeType = 'supervisor';

            const data: Record<string, unknown> = {
                label: fn.label,
                role_id: fn.role_id,
                role_name: role?.name ?? 'Unbekannte Rolle',
                role_color: role?.color ?? '#64748b',
                role_gradient: role?.gradient ?? 'from-slate-500 to-slate-700',
                role_icon_emoji: role?.icon_emoji ?? null,
                role_icon_url: role?.icon_url ?? null,
                skill_ids: fn.skill_ids ?? [],
                skill_names: [],
                config: fn.config ?? {},
            };

            if (isDynamicPool) {
                data.allowed_role_names = (fn.config?.allowed_role_ids ?? []).map((rid) => {
                    const r = lookup.find((role) => role.id === rid);
                    return r?.name ?? rid;
                });
            }

            return {
                id: fn.id,
                type: nodeType,
                position: fn.position,
                data,
            };
        });

        const edges: Edge[] = graph.edges
            .filter((fe) => fe.target !== null)
            .map((fe) => ({
                id: fe.id,
                source: fe.source,
                target: fe.target!,
                type: fe.edge_type ?? 'standard',
                label: fe.label,
                data: fe.condition ? { condition: fe.condition } : undefined,
            }));

        return { rfNodes: nodes, rfEdges: edges };
    }, [template, roles]);

    if (!template) return null;

    const ext = template as ExtendedTemplate;
    const icon = ext.icon_emoji || '🤖';
    const nodeCount = template.flow_graph?.nodes?.length ?? 0;

    return (
        <>
            {/* Backdrop */}
            <div
                onClick={onClose}
                className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
            />

            {/* Drawer */}
            <div className="fixed right-0 top-0 bottom-0 w-[720px] max-w-[95vw] bg-[#0d1729] border-l border-white/10 z-50 flex flex-col shadow-2xl">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
                    <div className="flex items-center gap-3 min-w-0">
                        <span className="text-3xl leading-none shrink-0">{icon}</span>
                        <div className="min-w-0">
                            <h2 className="text-2xl font-bold text-slate-100 truncate">
                                {template.name}
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                                {nodeCount === 0
                                    ? 'Free-Form Team'
                                    : `${nodeCount} Rolle${nodeCount === 1 ? '' : 'n'}`}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-slate-400 hover:text-slate-200 p-2 rounded-lg hover:bg-white/5 transition-colors shrink-0"
                        title="Schließen"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-6">
                    {/* Description */}
                    {template.description && (
                        <section>
                            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">
                                Beschreibung
                            </h3>
                            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                                {template.description}
                            </p>
                        </section>
                    )}

                    {/* Role list */}
                    <section>
                        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                            Rollen-Aufstellung
                        </h3>

                        {rolesLoading && (
                            <div className="space-y-2">
                                {[0, 1, 2].map((i) => (
                                    <div
                                        key={i}
                                        className="h-6 bg-white/5 rounded animate-pulse"
                                    />
                                ))}
                            </div>
                        )}

                        {rolesError && (
                            <p className="text-xs text-red-400">
                                Rollen konnten nicht geladen werden: {rolesError}
                            </p>
                        )}

                        {!rolesLoading && !rolesError && nodeCount === 0 && (
                            <p className="text-sm text-slate-400 italic">
                                Lead-Coordinator entscheidet zur Laufzeit über Sub-Agenten.
                            </p>
                        )}

                        {!rolesLoading && !rolesError && nodeCount > 0 && (
                            <ul className="space-y-1.5">
                                {template.flow_graph!.nodes.map((fn) => {
                                    const role = roles?.find((r) => r.id === fn.role_id);
                                    const roleEmoji = role?.icon_emoji || '👤';
                                    const roleName = role?.name ?? 'Unbekannte Rolle';
                                    return (
                                        <li
                                            key={fn.id}
                                            className="flex items-center gap-2 text-sm text-slate-300"
                                        >
                                            <span className="text-base shrink-0">{roleEmoji}</span>
                                            <span className="font-medium text-slate-100">
                                                {roleName}
                                            </span>
                                            <span className="text-slate-500">—</span>
                                            <span className="text-slate-400 truncate">
                                                {fn.label}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>

                    {/* Mini graph preview */}
                    <section>
                        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">
                            Vorschau
                        </h3>
                        <div className="h-64 rounded-lg border border-white/10 bg-[#0B1120] overflow-hidden">
                            {nodeCount === 0 ? (
                                <div className="h-full flex items-center justify-center px-6 text-center">
                                    <p className="text-sm text-slate-500 italic">
                                        Lead-Coordinator entscheidet zur Laufzeit über Sub-Agenten.
                                    </p>
                                </div>
                            ) : (
                                <ReactFlowProvider>
                                    <ReactFlow
                                        nodes={rfNodes}
                                        edges={rfEdges}
                                        nodeTypes={nodeTypes}
                                        edgeTypes={edgeTypes}
                                        nodesDraggable={false}
                                        nodesConnectable={false}
                                        elementsSelectable={false}
                                        fitView
                                        proOptions={{ hideAttribution: true }}
                                    >
                                        <Background gap={16} color="#1e293b" />
                                    </ReactFlow>
                                </ReactFlowProvider>
                            )}
                        </div>
                    </section>
                </div>

                {/* Footer: mission input + launch button */}
                <div className="px-5 py-4 border-t border-white/5 bg-[#0d1422] space-y-3">
                    <div>
                        <label
                            htmlFor="team-library-mission"
                            className="block text-xs font-bold uppercase tracking-widest text-slate-400 mb-1.5"
                        >
                            Mission
                        </label>
                        <textarea
                            id="team-library-mission"
                            value={mission}
                            onChange={(e) => setMission(e.target.value)}
                            rows={3}
                            placeholder="Was soll das Team erreichen? z.B. 'Recherche zu Geschäftsmodell-Tipps für Mittelstand-IT-Dienstleister'"
                            className="w-full px-3 py-2 rounded-lg text-sm bg-[#0B1120] border border-[#2d3136]
                                text-slate-100 placeholder-slate-500
                                focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/30
                                resize-none"
                        />
                    </div>
                    <button
                        onClick={() => onUseTemplate(template.id, mission.trim())}
                        disabled={mission.trim().length < MIN_MISSION_LENGTH}
                        className="w-full px-4 py-3 rounded-lg text-sm font-semibold
                            text-white bg-gradient-to-r from-purple-600 to-cyan-600
                            hover:from-purple-500 hover:to-cyan-500
                            disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed
                            transition-all shadow-lg shadow-purple-500/20 disabled:shadow-none"
                    >
                        {mission.trim().length < MIN_MISSION_LENGTH
                            ? 'Mission eingeben (min. 10 Zeichen)'
                            : 'Mit diesem Team starten'}
                    </button>
                </div>
            </div>
        </>
    );
}
