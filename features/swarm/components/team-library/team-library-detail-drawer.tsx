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
import type {
    FlowTemplate,
    AgentRole,
    InputSchema,
    InputValues,
} from '@/features/swarm/lib/types-v2';
import { InputForm, isInputFormValid } from './input-form';
import { resolveMissionTemplate } from '@/features/swarm/lib/mission-resolver';
import { RunModeSelector, resolveCronForMode, type RunMode } from './run-mode-selector';
import { validateCron } from '@/features/swarm/lib/cron';

/**
 * Migration 032 added icon_emoji to SwarmTeamTemplates;
 * read it via this loose extension type until M2d aligns the FlowTemplate type.
 */
type ExtendedTemplate = FlowTemplate & {
    icon_emoji?: string | null;
};

/** Pull the optional `mission_template` from the loosely-typed default_settings. */
function readMissionTemplate(tpl: FlowTemplate | null): string | undefined {
    const ds = tpl?.default_settings as { mission_template?: unknown } | undefined;
    return typeof ds?.mission_template === 'string' ? ds.mission_template : undefined;
}

export interface TeamLibraryDetailDrawerProps {
    template: FlowTemplate | null; // null = closed
    onClose: () => void;
    /**
     * M2b-1: payload is now `inputValues` (Record<string, string>).
     * For schema-less templates the drawer falls back to a single
     * `mission_text` textarea — same key the canonical payload uses,
     * so the parent always reads `inputValues.mission_text`.
     */
    onUseTemplate: (templateId: string, inputValues: InputValues) => void;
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
    const [values, setValues] = useState<InputValues>({});
    // M3a: schedule-mode state. `once` keeps the existing one-off-run flow.
    const [runMode, setRunMode] = useState<RunMode>('once');
    const [customCron, setCustomCron] = useState<string>('');
    const [scheduleSubmitting, setScheduleSubmitting] = useState(false);
    const [scheduleError, setScheduleError] = useState<string | null>(null);
    const [scheduleSuccess, setScheduleSuccess] = useState<{ nextRunAt: string } | null>(null);

    // Reset input values + schedule state whenever a different template is opened.
    useEffect(() => {
        setValues({});
        setRunMode('once');
        setCustomCron('');
        setScheduleError(null);
        setScheduleSuccess(null);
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

    // M2b-2: resolved mission preview for templates that declare a
    // `mission_template`. Computed at top-level (before the early-return)
    // so the hook order is stable across renders.
    const missionTemplate = readMissionTemplate(template);
    const missionPreview = useMemo(() => {
        if (!missionTemplate) return '';
        return resolveMissionTemplate(
            missionTemplate,
            values as Record<string, unknown>,
        ).trim();
    }, [missionTemplate, values]);

    if (!template) return null;

    const ext = template as ExtendedTemplate;
    const icon = ext.icon_emoji || '🤖';
    const nodeCount = template.flow_graph?.nodes?.length ?? 0;

    // M2b-1: prefer the schema-driven form when the template provides one.
    // Fallback to the legacy Mission-Textarea for hypothetical schema-less
    // templates (Free-Form has a `mission_text:long_string` schema and will
    // hit the form path).
    const schema: InputSchema = (template.input_schema as InputSchema | null) ?? [];
    const useFormPath = schema.length > 0;

    // Compute submit-validity + a payload that always exposes
    // `mission_text` so the parent can build the legacy `mission` field.
    let canSubmit = false;
    let onceLabel = 'Mit diesem Team starten';
    let payload: InputValues = values;
    if (useFormPath) {
        canSubmit = isInputFormValid(schema, values);
        // Materialize enum defaults at submit-time so the API receives them.
        const materialized: InputValues = { ...values };
        for (const f of schema) {
            if (f.type === 'enum' && !materialized[f.key] && f.default) {
                materialized[f.key] = f.default;
            }
        }
        payload = materialized;
        if (!canSubmit) onceLabel = 'Pflichtfelder ausfüllen';
    } else {
        // M2b-2: InputValues now allows PickerValue objects, but the
        // schema-less fallback only ever uses the legacy `mission_text` string
        // — coerce defensively so TypeScript narrows the union.
        const rawMission = values.mission_text;
        const fallbackMission =
            typeof rawMission === 'string' ? rawMission.trim() : '';
        canSubmit = fallbackMission.length >= MIN_MISSION_LENGTH;
        onceLabel = canSubmit
            ? 'Mit diesem Team starten'
            : 'Mission eingeben (min. 10 Zeichen)';
        payload = { ...values, mission_text: fallbackMission };
    }

    // M3a: schedule-mode submit-state. Once `runMode !== 'once'`, the inputs
    // must still validate AND the cron expression must parse.
    const cronExpression = resolveCronForMode(runMode, customCron);
    const cronValid =
        runMode === 'once'
            ? true
            : !!cronExpression && validateCron(cronExpression).ok;
    const scheduleCanSubmit = canSubmit && cronValid && !scheduleSubmitting && !scheduleSuccess;
    const submitLabel =
        runMode === 'once'
            ? onceLabel
            : scheduleSubmitting
                ? 'Schedule wird angelegt …'
                : !cronValid
                    ? 'Cron-Ausdruck ungültig'
                    : !canSubmit
                        ? onceLabel
                        : 'Schedule anlegen';

    async function handleSubmitClick() {
        if (!template) return;
        if (runMode === 'once') {
            onUseTemplate(template.id, payload);
            return;
        }
        if (!cronExpression) return;
        setScheduleError(null);
        setScheduleSubmitting(true);
        try {
            const res = await fetch('/api/swarm/schedules', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    template_id: template.id,
                    name: `${template.name} (Auto)`,
                    cron_expression: cronExpression,
                    input_values: payload,
                }),
            });
            const json = await res.json();
            if (!res.ok) {
                throw new Error(json?.error ?? `HTTP ${res.status}`);
            }
            setScheduleSuccess({ nextRunAt: json.schedule?.next_run_at ?? '' });
            setTimeout(() => {
                onClose();
            }, 1500);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Unbekannter Fehler';
            setScheduleError(message);
        } finally {
            setScheduleSubmitting(false);
        }
    }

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

                {/* Footer: schema-driven form (or legacy mission textarea fallback) + launch button */}
                <div className="px-5 py-4 border-t border-white/5 bg-[#0d1422] space-y-3">
                    {useFormPath ? (
                        <InputForm schema={schema} values={values} onChange={setValues} />
                    ) : (
                        <div>
                            <label
                                htmlFor="team-library-mission"
                                className="block text-xs font-bold uppercase tracking-widest text-slate-400 mb-1.5"
                            >
                                Mission
                            </label>
                            <textarea
                                id="team-library-mission"
                                value={
                                    typeof values.mission_text === 'string'
                                        ? values.mission_text
                                        : ''
                                }
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, mission_text: e.target.value }))
                                }
                                rows={3}
                                placeholder="Was soll das Team erreichen? z.B. 'Recherche zu Geschäftsmodell-Tipps für Mittelstand-IT-Dienstleister'"
                                className="w-full px-3 py-2 rounded-lg text-sm bg-[#0B1120] border border-[#2d3136]
                                    text-slate-100 placeholder-slate-500
                                    focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/30
                                    resize-none"
                            />
                        </div>
                    )}
                    {missionTemplate && (
                        <div
                            className="mt-1 px-3 py-2 rounded-lg bg-[#0B1120] border border-cyan-500/20
                                text-xs text-slate-300 whitespace-pre-wrap"
                        >
                            <div className="text-[10px] uppercase tracking-widest text-cyan-400 mb-1">
                                Mission-Vorschau
                            </div>
                            {missionPreview || '— Inputs befüllen —'}
                        </div>
                    )}

                    {/* M3a: Run-Mode selector (Einmalig / Täglich / Wöchentlich / Custom Cron) */}
                    <RunModeSelector
                        value={runMode}
                        onChange={(mode) => setRunMode(mode)}
                        customCron={customCron}
                        onCustomCronChange={setCustomCron}
                    />

                    {scheduleError && (
                        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                            {scheduleError}
                        </div>
                    )}

                    {scheduleSuccess && (
                        <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                            Schedule angelegt. Nächste Ausführung: {scheduleSuccess.nextRunAt
                                ? new Date(scheduleSuccess.nextRunAt).toLocaleString('de-DE', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                })
                                : '—'}
                        </div>
                    )}

                    <button
                        onClick={handleSubmitClick}
                        disabled={runMode === 'once' ? !canSubmit : !scheduleCanSubmit}
                        className="w-full px-4 py-3 rounded-lg text-sm font-semibold
                            text-white bg-gradient-to-r from-purple-600 to-cyan-600
                            hover:from-purple-500 hover:to-cyan-500
                            disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed
                            transition-all shadow-lg shadow-purple-500/20 disabled:shadow-none"
                    >
                        {submitLabel}
                    </button>
                </div>
            </div>
        </>
    );
}
