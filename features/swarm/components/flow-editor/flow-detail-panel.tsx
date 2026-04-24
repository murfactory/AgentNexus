'use client';

import React, { useState, useMemo } from 'react';
import type { Node } from '@xyflow/react';
import type { AgentRole, AgentSkill, EffortLevel } from '@/features/swarm/lib/types-v2';
import { X, Settings, Zap, Shield, RefreshCcw, Upload } from 'lucide-react';

// ---------------------
// Props
// ---------------------

interface FlowDetailPanelProps {
    selectedNode: Node | null;
    roles: AgentRole[];
    skills: AgentSkill[];
    onUpdateNode: (nodeId: string, data: Record<string, unknown>) => void;
    onClose: () => void;
}

// ---------------------
// Constants
// ---------------------

const EFFORT_LEVELS: { value: EffortLevel; label: string }[] = [
    { value: 'quick', label: 'Quick' },
    { value: 'standard', label: 'Standard' },
    { value: 'thorough', label: 'Thorough' },
    { value: 'max', label: 'Max' },
];

/**
 * Human-friendly labels + short descriptions for every known tool ID.
 * Shown in the detail panel so users understand what each checkbox toggles
 * without having to dig into the role editor.
 */
const TOOL_INFO: Record<string, { label: string; icon: string; description: string }> = {
    web_search: { label: 'Web-Suche', icon: '🔎', description: 'Sucht im Internet über die Brave Search API' },
    web_read: { label: 'Webseite lesen', icon: '📰', description: 'Lädt den Text einer URL und extrahiert den Inhalt' },
    read_file: { label: 'Datei lesen', icon: '📄', description: 'Liest Dateien vom Server-Filesystem' },
    write_file: { label: 'Datei schreiben', icon: '✍️', description: 'Erstellt oder überschreibt Dateien auf dem Server' },
    list_files: { label: 'Dateien auflisten', icon: '📁', description: 'Zeigt alle Dateien in einem Verzeichnis' },
    search_files: { label: 'Dateien durchsuchen', icon: '🔍', description: 'Volltext-Suche in Projektdateien' },
    generate_markdown: { label: 'Markdown erzeugen', icon: '📝', description: 'Rendert Text als strukturiertes Markdown-Dokument' },
    generate_pdf: { label: 'PDF erzeugen', icon: '📑', description: 'Konvertiert Inhalt in ein PDF-Dokument' },
    execute_code: { label: 'Code ausführen', icon: '⚙️', description: 'Führt Python/JS/Shell in einer sandboxed Azure Container Instance aus' },
    git_commit: { label: 'Git commit', icon: '💾', description: 'Committet Änderungen in den Swarm-Branch' },
    git_read_file: { label: 'Git-Datei lesen', icon: '📚', description: 'Liest eine Datei aus dem Git-Branch' },
    git_log: { label: 'Git-Historie', icon: '🕘', description: 'Holt Commit-Log des aktuellen Branches' },
    git_diff: { label: 'Git-Diff', icon: '🧬', description: 'Vergleicht zwei Git-Refs' },
    channel_list: { label: 'Channels auflisten', icon: '#️⃣', description: 'Zeigt alle Chat-Channels im Swarm' },
    channel_create: { label: 'Channel anlegen', icon: '➕', description: 'Erstellt einen neuen Chat-Channel' },
    channel_post: { label: 'In Channel posten', icon: '💬', description: 'Sendet Nachricht in einen Channel' },
    channel_read: { label: 'Channel lesen', icon: '👁️', description: 'Liest Nachrichten aus einem Channel' },
    channel_subscribe: { label: 'Channel abonnieren', icon: '🔔', description: 'Abonniert einen Channel — Nachrichten fließen automatisch in den Kontext' },
};

function toolInfo(id: string) {
    return TOOL_INFO[id] ?? { label: id, icon: '🧰', description: 'Custom-Tool' };
}

// ---------------------
// Section Header
// ---------------------

function SectionHeader({ title, icon }: { title: string; icon?: React.ReactNode }) {
    return (
        <div className="flex items-center gap-2 pt-4 pb-2 border-t border-white/5">
            {icon && <span className="text-slate-500">{icon}</span>}
            <h3 className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                {title}
            </h3>
        </div>
    );
}

// ---------------------
// Toggle Switch
// ---------------------

function Toggle({
    label,
    checked,
    onChange,
}: {
    label: string;
    checked: boolean;
    onChange: (value: boolean) => void;
}) {
    return (
        <label className="flex items-center justify-between py-1.5 cursor-pointer group">
            <span className="text-xs text-slate-400 group-hover:text-slate-300 transition-colors">
                {label}
            </span>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => onChange(!checked)}
                className={`
                    relative w-8 h-[18px] rounded-full transition-colors duration-200
                    ${checked ? 'bg-cyan-600' : 'bg-slate-700'}
                `}
            >
                <span
                    className={`
                        absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white
                        transition-transform duration-200
                        ${checked ? 'translate-x-[14px]' : 'translate-x-0'}
                    `}
                />
            </button>
        </label>
    );
}

// ---------------------
// FlowDetailPanel Component
// ---------------------

export function FlowDetailPanel({
    selectedNode,
    roles,
    skills,
    onUpdateNode,
    onClose,
}: FlowDetailPanelProps) {
    const [promptExpanded, setPromptExpanded] = useState(false);

    // Resolve role and node data from selected node
    const nodeData = selectedNode?.data as Record<string, unknown> | undefined;
    const roleId = nodeData?.role_id as string | undefined;
    const role = useMemo(
        () => roles.find((r) => r.id === roleId),
        [roles, roleId],
    );

    const nodeLabel = (nodeData?.label as string) ?? '';
    const nodeSkillIds = (nodeData?.skill_ids as string[]) ?? [];
    const nodeConfig = (nodeData?.config as Record<string, unknown>) ?? {};

    // Tool IDs from the role
    const roleToolIds = role?.tool_ids ?? [];

    // Overridden tools at node level (stored as disabled_tool_ids in config)
    const disabledToolIds = (nodeConfig.disabled_tool_ids as string[]) ?? [];

    // Available skills filtered by compatible_role_ids
    const availableSkills = useMemo(() => {
        if (!roleId) return skills;
        return skills.filter((s) => {
            if (!s.compatible_role_ids || s.compatible_role_ids.length === 0) return true;
            return s.compatible_role_ids.includes(roleId);
        });
    }, [skills, roleId]);

    const unassignedSkills = useMemo(
        () => availableSkills.filter((s) => !nodeSkillIds.includes(s.id)),
        [availableSkills, nodeSkillIds],
    );

    // Config helpers
    const canSpawn = Boolean(nodeConfig.can_spawn_agents ?? role?.permissions.can_spawn_agents);
    const maxSpawn = (nodeConfig.max_spawn as number) ?? 3;
    const canAdjustEffort = Boolean(nodeConfig.can_adjust_effort ?? role?.permissions.can_adjust_effort);
    const canCreateChannels = Boolean(nodeConfig.can_create_channels ?? role?.permissions.can_create_channels);
    const canResetContext = Boolean(nodeConfig.can_reset_context ?? role?.permissions.can_reset_context);
    const effortLevel = (nodeConfig.effort_level as EffortLevel) ?? 'standard';

    // Update helpers
    const update = (data: Record<string, unknown>) => {
        if (!selectedNode) return;
        onUpdateNode(selectedNode.id, data);
    };

    const updateConfig = (field: string, value: unknown) => {
        update({ config: { ...nodeConfig, [field]: value } });
    };

    const handleLabelChange = (value: string) => {
        update({ label: value });
    };

    const handleToggleTool = (toolId: string) => {
        const newDisabled = disabledToolIds.includes(toolId)
            ? disabledToolIds.filter((id) => id !== toolId)
            : [...disabledToolIds, toolId];
        updateConfig('disabled_tool_ids', newDisabled);
    };

    const handleAddSkill = (skillId: string) => {
        update({ skill_ids: [...nodeSkillIds, skillId] });
    };

    const handleRemoveSkill = (skillId: string) => {
        update({ skill_ids: nodeSkillIds.filter((id) => id !== skillId) });
    };

    // ---------------------
    // Empty State
    // ---------------------

    if (!selectedNode) {
        return (
            <div className="w-[320px] flex-shrink-0 bg-[#0D1526] border-l border-white/5 flex items-center justify-center">
                <div className="text-center px-8">
                    <Settings className="w-8 h-8 text-slate-600 mx-auto mb-3" />
                    <p className="text-sm text-slate-500">Select a node to configure it</p>
                </div>
            </div>
        );
    }

    // ---------------------
    // Render
    // ---------------------

    const systemPrompt = role?.system_prompt ?? '';
    const promptPreview = promptExpanded ? systemPrompt : systemPrompt.slice(0, 200);

    return (
        <div className="w-[320px] flex-shrink-0 bg-[#0D1526] border-l border-white/5 flex flex-col overflow-hidden">
            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto">
                <div className="p-4 space-y-1">

                    {/* ========================= */}
                    {/* 1. Header */}
                    {/* ========================= */}
                    <div className="flex items-start gap-2 pb-3">
                        <div className="flex-1 min-w-0">
                            <input
                                type="text"
                                value={nodeLabel}
                                onChange={(e) => handleLabelChange(e.target.value)}
                                className="w-full bg-transparent border-b border-white/10 text-sm font-semibold text-slate-200
                                    placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50
                                    transition-colors pb-1"
                                placeholder="Node label..."
                            />
                            {role && (
                                <span
                                    className="inline-block mt-2 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded"
                                    style={{
                                        backgroundColor: `color-mix(in srgb, ${role.color} 20%, transparent)`,
                                        color: role.color,
                                    }}
                                >
                                    {role.icon_emoji && <span className="mr-1">{role.icon_emoji}</span>}
                                    {role.name}
                                </span>
                            )}
                        </div>
                        <button
                            onClick={onClose}
                            className="p-1 rounded-md hover:bg-white/5 text-slate-500 hover:text-white transition-colors flex-shrink-0"
                            title="Close panel"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    {/* ========================= */}
                    {/* 2. Role Config */}
                    {/* ========================= */}
                    <SectionHeader title="Role Config" icon={<Shield className="w-3.5 h-3.5" />} />

                    {/* Role name (read-only) */}
                    <div className="py-1.5">
                        <label className="block text-[10px] text-slate-600 mb-1">Role</label>
                        <p className="text-xs text-slate-300">{role?.name ?? 'Unknown'}</p>
                    </div>

                    {/* System prompt preview */}
                    {systemPrompt && (
                        <div className="py-1.5">
                            <label className="block text-[10px] text-slate-600 mb-1">System Prompt</label>
                            <p className="text-[11px] text-slate-400 leading-relaxed whitespace-pre-wrap break-words">
                                {promptPreview}
                                {systemPrompt.length > 200 && !promptExpanded && '...'}
                            </p>
                            {systemPrompt.length > 200 && (
                                <button
                                    onClick={() => setPromptExpanded(!promptExpanded)}
                                    className="text-[10px] text-cyan-500 hover:text-cyan-400 mt-1 transition-colors"
                                >
                                    {promptExpanded ? 'Show less' : 'Show more'}
                                </button>
                            )}
                        </div>
                    )}

                    {/* Verfügbare Werkzeuge */}
                    <div className="py-1.5">
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                            Werkzeuge dieser Rolle
                        </label>
                        <p className="text-[11px] text-slate-500 mb-2 leading-relaxed">
                            Diese Werkzeuge kann der Agent benutzen. Haken weg = für diesen Node deaktivieren.
                            Rolle selbst bearbeiten: „Rollen" im Hauptmenü.
                        </p>
                        {roleToolIds.length === 0 ? (
                            <div className="text-[11px] text-amber-400/80 bg-amber-500/5 border border-amber-500/20 rounded px-2 py-1.5">
                                ⚠️ Diese Rolle hat keine Werkzeuge. Agent kann nur swarm-interne Aktionen (Chat/Task-Status) — keine Web-Suche, kein Code, keine Files.
                            </div>
                        ) : (
                            <div className="space-y-1">
                                {roleToolIds.map((toolId) => {
                                    const info = toolInfo(toolId);
                                    const enabled = !disabledToolIds.includes(toolId);
                                    return (
                                        <label
                                            key={toolId}
                                            title={info.description}
                                            className={`flex items-start gap-2 py-1.5 px-2 rounded cursor-pointer transition-colors
                                                ${enabled ? 'bg-slate-800/30 hover:bg-slate-800/50' : 'bg-slate-800/10 hover:bg-slate-800/20'}`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={enabled}
                                                onChange={() => handleToggleTool(toolId)}
                                                className="mt-0.5 w-4 h-4 rounded border-slate-600 bg-[#1a1d21]
                                                    text-cyan-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <span>{info.icon}</span>
                                                    <span className={`text-xs font-medium ${enabled ? 'text-slate-200' : 'text-slate-500'}`}>
                                                        {info.label}
                                                    </span>
                                                </div>
                                                <p className={`text-[10px] mt-0.5 leading-snug ${enabled ? 'text-slate-500' : 'text-slate-600'}`}>
                                                    {info.description}
                                                </p>
                                            </div>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* ========================= */}
                    {/* 3. Skills */}
                    {/* ========================= */}
                    <SectionHeader title="Skills" icon={<Zap className="w-3.5 h-3.5" />} />

                    {/* Assigned skills as removable chips */}
                    <div className="flex flex-wrap gap-1.5 py-1.5">
                        {nodeSkillIds.length === 0 && (
                            <span className="text-[10px] text-slate-600 italic">No skills assigned</span>
                        )}
                        {nodeSkillIds.map((skillId) => {
                            const skill = skills.find((s) => s.id === skillId);
                            return (
                                <span
                                    key={skillId}
                                    className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full
                                        bg-white/5 text-slate-300 border border-white/5"
                                >
                                    {skill?.name ?? skillId}
                                    <button
                                        onClick={() => handleRemoveSkill(skillId)}
                                        className="hover:text-red-400 transition-colors"
                                        title="Remove skill"
                                    >
                                        <X className="w-2.5 h-2.5" />
                                    </button>
                                </span>
                            );
                        })}
                    </div>

                    {/* Add skill dropdown */}
                    {unassignedSkills.length > 0 && (
                        <select
                            value=""
                            onChange={(e) => {
                                if (e.target.value) handleAddSkill(e.target.value);
                            }}
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-2.5 py-1.5
                                text-[11px] text-slate-400 focus:outline-none focus:border-cyan-500/50 transition-colors"
                        >
                            <option value="">Add a skill...</option>
                            {unassignedSkills.map((skill) => (
                                <option key={skill.id} value={skill.id}>
                                    {skill.name}
                                </option>
                            ))}
                        </select>
                    )}

                    {/* ========================= */}
                    {/* 4. Agent Settings */}
                    {/* ========================= */}
                    <SectionHeader title="Agent Settings" icon={<Settings className="w-3.5 h-3.5" />} />

                    {/* Effort level */}
                    <div className="py-1.5">
                        <label className="block text-[10px] text-slate-600 mb-1">Effort Level</label>
                        <select
                            value={effortLevel}
                            onChange={(e) => updateConfig('effort_level', e.target.value)}
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg px-2.5 py-1.5
                                text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50 transition-colors"
                        >
                            {EFFORT_LEVELS.map((lvl) => (
                                <option key={lvl.value} value={lvl.value}>
                                    {lvl.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Can spawn agents */}
                    <Toggle
                        label="Can spawn agents"
                        checked={canSpawn}
                        onChange={(v) => updateConfig('can_spawn_agents', v)}
                    />

                    {/* Max spawn (only if can_spawn_agents) */}
                    {canSpawn && (
                        <div className="py-1.5 pl-4">
                            <label className="block text-[10px] text-slate-600 mb-1">Max Spawn</label>
                            <input
                                type="number"
                                value={maxSpawn}
                                min={1}
                                max={20}
                                onChange={(e) => updateConfig('max_spawn', parseInt(e.target.value) || 1)}
                                className="w-20 bg-[#1a1d21] border border-[#2d3136] rounded-lg px-2.5 py-1.5
                                    text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50 transition-colors"
                            />
                        </div>
                    )}

                    {/* Can adjust effort */}
                    <Toggle
                        label="Can adjust effort"
                        checked={canAdjustEffort}
                        onChange={(v) => updateConfig('can_adjust_effort', v)}
                    />

                    {/* Can create channels */}
                    <Toggle
                        label="Can create channels"
                        checked={canCreateChannels}
                        onChange={(v) => updateConfig('can_create_channels', v)}
                    />

                    {/* Can reset context */}
                    <Toggle
                        label="Can reset context"
                        checked={canResetContext}
                        onChange={(v) => updateConfig('can_reset_context', v)}
                    />

                    {/* ========================= */}
                    {/* 5. Context Images */}
                    {/* ========================= */}
                    <SectionHeader title="Context Images" icon={<Upload className="w-3.5 h-3.5" />} />

                    <div className="py-2">
                        <div
                            className="border-2 border-dashed border-white/10 rounded-lg p-4
                                flex flex-col items-center justify-center gap-2
                                hover:border-white/20 transition-colors cursor-pointer"
                        >
                            <Upload className="w-5 h-5 text-slate-600" />
                            <p className="text-[10px] text-slate-500 text-center">
                                Upload images to provide as context
                            </p>
                        </div>
                    </div>

                    {/* ========================= */}
                    {/* 6. Edge Conditions */}
                    {/* ========================= */}
                    <SectionHeader title="Edge Conditions" icon={<RefreshCcw className="w-3.5 h-3.5" />} />

                    <p className="text-[10px] text-slate-500 italic py-1.5">
                        Edge conditions configured via edge properties
                    </p>
                </div>
            </div>
        </div>
    );
}
