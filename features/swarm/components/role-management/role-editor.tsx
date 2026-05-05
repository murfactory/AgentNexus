'use client';

import React, { useState, useMemo } from 'react';
import type { AgentRole, RolePermissions } from '@/features/swarm/lib/types-v2';
import {
    ArrowLeft,
    Save,
    Loader2,
    Eye,
    Shield,
    Plug,
} from 'lucide-react';
import { McpMultiSelect } from '@/features/swarm/components/mcp-multi-select';

// =============================================
// Constants
// =============================================

const COLOR_GRADIENTS: Record<string, string> = {
    purple: 'from-purple-600 to-indigo-600',
    cyan: 'from-cyan-600 to-blue-600',
    amber: 'from-amber-600 to-orange-600',
    emerald: 'from-emerald-600 to-green-600',
    rose: 'from-rose-600 to-pink-600',
    slate: 'from-slate-600 to-slate-600',
    blue: 'from-blue-600 to-indigo-600',
    indigo: 'from-indigo-600 to-violet-600',
    pink: 'from-pink-600 to-rose-600',
    orange: 'from-orange-600 to-amber-600',
};

const COLOR_OPTIONS = Object.keys(COLOR_GRADIENTS);

const COLOR_DISPLAY: Record<string, { bg: string; ring: string }> = {
    purple:  { bg: 'bg-purple-500',  ring: 'ring-purple-400' },
    cyan:    { bg: 'bg-cyan-500',    ring: 'ring-cyan-400' },
    amber:   { bg: 'bg-amber-500',   ring: 'ring-amber-400' },
    emerald: { bg: 'bg-emerald-500', ring: 'ring-emerald-400' },
    rose:    { bg: 'bg-rose-500',    ring: 'ring-rose-400' },
    slate:   { bg: 'bg-slate-500',   ring: 'ring-slate-400' },
    blue:    { bg: 'bg-blue-500',    ring: 'ring-blue-400' },
    indigo:  { bg: 'bg-indigo-500',  ring: 'ring-indigo-400' },
    pink:    { bg: 'bg-pink-500',    ring: 'ring-pink-400' },
    orange:  { bg: 'bg-orange-500',  ring: 'ring-orange-400' },
};

// Tool categories for the checkbox grid
const TOOL_CATEGORIES: { category: string; tools: { id: string; label: string }[] }[] = [
    {
        category: 'File',
        tools: [
            { id: 'read_file', label: 'Read File' },
            { id: 'write_file', label: 'Write File' },
            { id: 'list_files', label: 'List Files' },
            { id: 'search_files', label: 'Search Files' },
        ],
    },
    {
        category: 'Web',
        tools: [
            { id: 'web_search', label: 'Web Search' },
            { id: 'web_read', label: 'Web Read' },
        ],
    },
    {
        category: 'Document',
        tools: [
            { id: 'generate_pdf', label: 'Generate PDF' },
            { id: 'generate_markdown', label: 'Generate Markdown' },
        ],
    },
    {
        category: 'Code',
        tools: [
            { id: 'execute_code', label: 'Execute Code' },
        ],
    },
];

const ALL_TOOL_IDS = TOOL_CATEGORIES.flatMap(c => c.tools.map(t => t.id));

// =============================================
// Props
// =============================================

interface RoleEditorProps {
    role: AgentRole | null; // null = creating new
    onSave: () => void;
    onCancel: () => void;
}

// =============================================
// Component
// =============================================

export function RoleEditor({ role, onSave, onCancel }: RoleEditorProps) {
    const isEditing = role !== null;
    const isSystem = role?.is_system ?? false;

    // --- Form state ---
    const [name, setName] = useState(role?.name ?? '');
    const [description, setDescription] = useState(role?.description ?? '');
    const [iconEmoji, setIconEmoji] = useState(role?.icon_emoji ?? '');
    const [iconUrl, setIconUrl] = useState(role?.icon_url ?? '');
    const [color, setColor] = useState(role?.color ?? 'slate');
    const [systemPrompt, setSystemPrompt] = useState(role?.system_prompt ?? '');
    const [toolIds, setToolIds] = useState<string[]>(role?.tool_ids ?? []);
    const [mcpConnectionIds, setMcpConnectionIds] = useState<string[]>(role?.mcp_connection_ids ?? []);
    const [permissions, setPermissions] = useState<RolePermissions>(
        role?.permissions ?? {
            can_spawn_agents: false,
            can_adjust_effort: false,
            can_create_channels: false,
            can_reset_context: false,
        }
    );

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Derived gradient
    const gradient = COLOR_GRADIENTS[color] ?? COLOR_GRADIENTS.slate;

    // --- Handlers ---

    const toggleTool = (toolId: string) => {
        setToolIds(prev =>
            prev.includes(toolId)
                ? prev.filter(id => id !== toolId)
                : [...prev, toolId]
        );
    };

    const togglePermission = (key: keyof RolePermissions) => {
        setPermissions(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const handleSave = async () => {
        if (!name.trim()) {
            setError('Name ist erforderlich');
            return;
        }
        if (!systemPrompt.trim()) {
            setError('System Prompt ist erforderlich');
            return;
        }

        setSaving(true);
        setError(null);

        const body = {
            name: name.trim(),
            description: description.trim() || null,
            icon_emoji: iconEmoji.trim() || null,
            icon_url: iconUrl.trim() || null,
            color,
            gradient,
            system_prompt: systemPrompt.trim(),
            tool_ids: toolIds,
            mcp_connection_ids: mcpConnectionIds,
            permissions,
        };

        try {
            const url = isEditing ? `/api/swarm/roles/${role.id}` : '/api/swarm/roles';
            const method = isEditing ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error || `Fehler ${res.status}`);
                return;
            }

            onSave();
        } catch (err: any) {
            setError(err?.message || 'Verbindung fehlgeschlagen');
        } finally {
            setSaving(false);
        }
    };

    // --- Sections ---

    const inputClass =
        'w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl px-4 py-3 text-slate-200 text-sm placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition-colors';
    const labelClass = 'block text-sm font-medium text-slate-300 mb-2';
    const smallLabelClass = 'block text-xs font-medium text-slate-400 mb-1.5';

    return (
        <div className="min-h-screen w-full bg-[#0B1120]">
            {/* Background glow */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-1/4 left-1/3 w-[600px] h-[600px] bg-purple-600/5 rounded-full blur-3xl" />
                <div className="absolute bottom-1/4 right-1/3 w-[600px] h-[600px] bg-cyan-600/5 rounded-full blur-3xl" />
            </div>

            {/* Header */}
            <div className="relative z-10 border-b border-white/5 bg-slate-950/50 backdrop-blur-xl">
                <div className="container mx-auto px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={onCancel}
                            className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                            title="Abbrechen"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div>
                            <h1 className="text-lg font-bold text-slate-200">
                                {isEditing ? 'Rolle bearbeiten' : 'Neue Rolle erstellen'}
                            </h1>
                            <p className="text-xs text-slate-500">
                                {isEditing ? role.name : 'Definiere eine neue Agent-Rolle'}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={handleSave}
                        disabled={saving || isSystem}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                            bg-gradient-to-r from-purple-600 to-cyan-600
                            hover:from-purple-500 hover:to-cyan-500
                            text-white font-medium text-sm
                            shadow-lg shadow-purple-900/20
                            disabled:opacity-50 disabled:cursor-not-allowed
                            transition-all duration-200 hover:scale-[1.02]"
                    >
                        {saving ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Speichern...
                            </>
                        ) : (
                            <>
                                <Save className="w-4 h-4" />
                                Speichern
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* Form */}
            <div className="relative z-10 container mx-auto px-6 py-8 max-w-4xl">
                {isSystem && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 mb-6 flex items-center gap-3">
                        <Shield className="w-5 h-5 text-amber-400 flex-shrink-0" />
                        <p className="text-sm text-amber-300">
                            System-Rollen koennen nur angesehen, aber nicht bearbeitet werden.
                        </p>
                    </div>
                )}

                {error && (
                    <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 mb-6 flex items-start gap-3">
                        <div className="w-2 h-2 rounded-full bg-red-500 mt-1.5 flex-shrink-0" />
                        <p className="text-sm text-red-400">{error}</p>
                    </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Left column: Main form (2/3) */}
                    <div className="lg:col-span-2 space-y-6">

                        {/* --- Basic Info --- */}
                        <section className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                            <h2 className="text-sm font-semibold text-slate-200 mb-5">Grundlagen</h2>

                            <div className="space-y-4">
                                {/* Name */}
                                <div>
                                    <label className={labelClass}>Name *</label>
                                    <input
                                        type="text"
                                        value={name}
                                        onChange={e => setName(e.target.value)}
                                        placeholder="z.B. Code Reviewer, Research Analyst..."
                                        maxLength={100}
                                        disabled={isSystem}
                                        className={inputClass}
                                    />
                                </div>

                                {/* Description */}
                                <div>
                                    <label className={labelClass}>Beschreibung</label>
                                    <textarea
                                        value={description}
                                        onChange={e => setDescription(e.target.value)}
                                        placeholder="Was macht diese Rolle? Wann soll sie eingesetzt werden?"
                                        rows={3}
                                        maxLength={500}
                                        disabled={isSystem}
                                        className={`${inputClass} resize-none`}
                                    />
                                </div>

                                {/* Icon + Color row */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className={smallLabelClass}>Icon (Emoji)</label>
                                        <input
                                            type="text"
                                            value={iconEmoji}
                                            onChange={e => setIconEmoji(e.target.value)}
                                            placeholder="z.B. &#129302;"
                                            maxLength={4}
                                            disabled={isSystem}
                                            className={inputClass}
                                        />
                                    </div>
                                    <div>
                                        <label className={smallLabelClass}>Icon URL (optional)</label>
                                        <input
                                            type="text"
                                            value={iconUrl}
                                            onChange={e => setIconUrl(e.target.value)}
                                            placeholder="https://..."
                                            disabled={isSystem}
                                            className={inputClass}
                                        />
                                    </div>
                                </div>

                                {/* Color picker */}
                                <div>
                                    <label className={smallLabelClass}>Farbe</label>
                                    <div className="flex flex-wrap gap-2">
                                        {COLOR_OPTIONS.map(c => {
                                            const display = COLOR_DISPLAY[c];
                                            const isSelected = color === c;
                                            return (
                                                <button
                                                    key={c}
                                                    type="button"
                                                    onClick={() => !isSystem && setColor(c)}
                                                    disabled={isSystem}
                                                    className={`w-8 h-8 rounded-lg ${display.bg} transition-all
                                                        ${isSelected
                                                            ? `ring-2 ${display.ring} ring-offset-2 ring-offset-[#1a1d21] scale-110`
                                                            : 'opacity-50 hover:opacity-80'
                                                        }
                                                        disabled:cursor-not-allowed`}
                                                    title={c}
                                                />
                                            );
                                        })}
                                    </div>
                                    <p className="text-[10px] text-slate-600 mt-1.5">
                                        Gradient: <code className="text-slate-500">{COLOR_GRADIENTS[color]}</code>
                                    </p>
                                </div>
                            </div>
                        </section>

                        {/* --- System Prompt --- */}
                        <section className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                            <h2 className="text-sm font-semibold text-slate-200 mb-2">System Prompt *</h2>
                            <p className="text-[11px] text-slate-500 mb-4">
                                Definiert das Verhalten des Agenten. Nutze Platzhalter:&nbsp;
                                <code className="text-cyan-400/60">{'{{mission}}'}</code>,&nbsp;
                                <code className="text-cyan-400/60">{'{{effort_level}}'}</code>,&nbsp;
                                <code className="text-cyan-400/60">{'{{context}}'}</code>
                            </p>
                            <textarea
                                value={systemPrompt}
                                onChange={e => setSystemPrompt(e.target.value)}
                                rows={12}
                                maxLength={50000}
                                disabled={isSystem}
                                placeholder={`Du bist ein {role_name} Agent.\n\nDeine Mission: {mission}\nEffort Level: {effort_level}\n\nKontext:\n{context}\n\nDeine Aufgaben:\n1. ...\n2. ...\n3. ...`}
                                className={`${inputClass} resize-y font-mono text-xs`}
                            />
                            <p className="text-[10px] text-slate-600 mt-1">
                                {systemPrompt.length} / 50.000 Zeichen
                            </p>
                        </section>

                        {/* --- Tools --- */}
                        <section className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                            <div className="flex items-center justify-between mb-5">
                                <h2 className="text-sm font-semibold text-slate-200">Tools</h2>
                                <span className="text-[10px] text-slate-500">
                                    {toolIds.length} / {ALL_TOOL_IDS.length} ausgewaehlt
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                {TOOL_CATEGORIES.map(cat => (
                                    <div key={cat.category}>
                                        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                                            {cat.category}
                                        </h3>
                                        <div className="space-y-1.5">
                                            {cat.tools.map(t => {
                                                const checked = toolIds.includes(t.id);
                                                return (
                                                    <label
                                                        key={t.id}
                                                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border cursor-pointer transition-all
                                                            ${checked
                                                                ? 'bg-cyan-500/5 border-cyan-500/20 text-slate-200'
                                                                : 'bg-[#151921] border-white/5 text-slate-500 hover:border-white/10 hover:text-slate-400'
                                                            }
                                                            ${isSystem ? 'pointer-events-none' : ''}`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => toggleTool(t.id)}
                                                            disabled={isSystem}
                                                            className="w-3.5 h-3.5 rounded border-slate-600 bg-[#0B1120] text-cyan-500 focus:ring-cyan-500/30 focus:ring-offset-0"
                                                        />
                                                        <span className="text-xs">{t.label}</span>
                                                        <code className="text-[9px] text-slate-600 ml-auto">{t.id}</code>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* --- MCPs (V3 / M3b-2) --- */}
                        <section className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                            <div className="flex items-center justify-between mb-2">
                                <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                                    <Plug className="w-4 h-4 text-cyan-400" />
                                    MCPs
                                </h2>
                                <span className="text-[10px] text-slate-500">
                                    {mcpConnectionIds.length} ausgewaehlt
                                </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mb-4">
                                Welche MCP-Server soll diese Rolle nutzen koennen? Tools werden mit dem
                                Connection-Namen-Prefix verfuegbar (z.B. <code className="text-cyan-400/70">github.list_issues</code>).
                            </p>
                            <McpMultiSelect
                                value={mcpConnectionIds}
                                onChange={setMcpConnectionIds}
                                disabled={isSystem}
                            />
                        </section>

                        {/* --- Permissions --- */}
                        <section className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                            <h2 className="text-sm font-semibold text-slate-200 mb-5">Berechtigungen</h2>

                            <div className="space-y-3">
                                <PermissionToggle
                                    label="Agenten erzeugen"
                                    description="Agent kann neue Sub-Agenten spawnen"
                                    checked={permissions.can_spawn_agents}
                                    onChange={() => togglePermission('can_spawn_agents')}
                                    disabled={isSystem}
                                />
                                <PermissionToggle
                                    label="Effort anpassen"
                                    description="Agent kann den Effort-Level fuer sich oder Sub-Agenten aendern"
                                    checked={permissions.can_adjust_effort}
                                    onChange={() => togglePermission('can_adjust_effort')}
                                    disabled={isSystem}
                                />
                                <PermissionToggle
                                    label="Channels erstellen"
                                    description="Agent kann neue Kommunikations-Channels anlegen"
                                    checked={permissions.can_create_channels}
                                    onChange={() => togglePermission('can_create_channels')}
                                    disabled={isSystem}
                                />
                                <PermissionToggle
                                    label="Kontext zuruecksetzen"
                                    description="Agent kann seinen Kontext zusammenfassen und neu starten"
                                    checked={permissions.can_reset_context}
                                    onChange={() => togglePermission('can_reset_context')}
                                    disabled={isSystem}
                                />
                            </div>
                        </section>
                    </div>

                    {/* Right column: Preview (1/3) */}
                    <div className="lg:col-span-1">
                        <div className="sticky top-8 space-y-6">
                            {/* Node Preview */}
                            <section className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                                <div className="flex items-center gap-2 mb-4">
                                    <Eye className="w-4 h-4 text-slate-500" />
                                    <h2 className="text-sm font-semibold text-slate-200">Vorschau</h2>
                                </div>

                                <RoleNodePreview
                                    name={name || 'Neue Rolle'}
                                    emoji={iconEmoji}
                                    color={color}
                                    gradient={gradient}
                                    toolCount={toolIds.length}
                                    permissions={permissions}
                                />
                            </section>

                            {/* Quick stats */}
                            <section className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-6">
                                <h2 className="text-sm font-semibold text-slate-200 mb-4">Zusammenfassung</h2>
                                <div className="space-y-2.5">
                                    <StatRow label="Tools" value={`${toolIds.length} ausgewaehlt`} />
                                    <StatRow label="Farbe" value={color} />
                                    <StatRow label="Gradient" value={gradient} />
                                    <StatRow
                                        label="Berechtigungen"
                                        value={`${Object.values(permissions).filter(Boolean).length} / 4`}
                                    />
                                    <StatRow
                                        label="Prompt-Laenge"
                                        value={`${systemPrompt.length} Zeichen`}
                                    />
                                </div>
                            </section>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

// =============================================
// Sub-components
// =============================================

function PermissionToggle({
    label,
    description,
    checked,
    onChange,
    disabled,
}: {
    label: string;
    description: string;
    checked: boolean;
    onChange: () => void;
    disabled: boolean;
}) {
    return (
        <div
            className={`flex items-center justify-between px-4 py-3 rounded-lg border transition-all
                ${checked
                    ? 'bg-cyan-500/5 border-cyan-500/20'
                    : 'bg-[#151921] border-white/5'
                }
                ${disabled ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`}
            onClick={() => !disabled && onChange()}
        >
            <div>
                <p className="text-sm text-slate-200">{label}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{description}</p>
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={(e) => { e.stopPropagation(); if (!disabled) onChange(); }}
                disabled={disabled}
                className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors duration-200 ease-in-out
                    ${checked ? 'bg-cyan-600' : 'bg-slate-700'}
                    disabled:cursor-not-allowed`}
            >
                <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out mt-0.5
                        ${checked ? 'translate-x-4 ml-0.5' : 'translate-x-0.5'}`}
                />
            </button>
        </div>
    );
}

function StatRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">{label}</span>
            <span className="text-slate-300 font-medium capitalize">{value}</span>
        </div>
    );
}

function RoleNodePreview({
    name,
    emoji,
    color,
    gradient,
    toolCount,
    permissions,
}: {
    name: string;
    emoji: string;
    color: string;
    gradient: string;
    toolCount: number;
    permissions: RolePermissions;
}) {
    const colorDisplay = COLOR_DISPLAY[color] ?? COLOR_DISPLAY.slate;

    return (
        <div className="flex flex-col items-center">
            {/* Node card simulation */}
            <div className="w-full max-w-[200px] bg-[#151921] border border-white/10 rounded-xl p-4 relative">
                {/* Color bar top */}
                <div className={`absolute top-0 left-3 right-3 h-0.5 rounded-b bg-gradient-to-r ${gradient}`} />

                {/* Icon */}
                <div className="flex justify-center mb-3">
                    <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${gradient} flex items-center justify-center text-lg shadow-lg`}>
                        {emoji || <Shield className="w-5 h-5 text-white/80" />}
                    </div>
                </div>

                {/* Name */}
                <p className="text-xs font-semibold text-slate-200 text-center truncate mb-2">
                    {name}
                </p>

                {/* Badges */}
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-slate-500">
                        {toolCount} Tools
                    </span>
                    {permissions.can_spawn_agents && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400">
                            Spawn
                        </span>
                    )}
                    {permissions.can_reset_context && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400">
                            Reset
                        </span>
                    )}
                </div>

                {/* Connection dots (visual decoration) */}
                <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-[#151921] bg-slate-600" />
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-[#151921] bg-slate-600" />
            </div>

            <p className="text-[10px] text-slate-600 mt-4 text-center">
                So sieht der Knoten im Flow Editor aus
            </p>
        </div>
    );
}
