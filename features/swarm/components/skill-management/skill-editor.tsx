'use client';

import React, { useState, useEffect, useMemo } from 'react';
import type { AgentSkill, AgentRole } from '@/features/swarm/lib/types-v2';
import { ArrowLeft, Save, Loader2, Info, Plug } from 'lucide-react';
import { McpMultiSelect } from '@/features/swarm/components/mcp-multi-select';

// ---------------------
// Tool Groups
// ---------------------

interface ToolGroup {
    label: string;
    tools: { id: string; label: string }[];
}

const TOOL_GROUPS: ToolGroup[] = [
    {
        label: 'File',
        tools: [
            { id: 'read_file', label: 'read_file' },
            { id: 'write_file', label: 'write_file' },
            { id: 'list_files', label: 'list_files' },
            { id: 'search_files', label: 'search_files' },
        ],
    },
    {
        label: 'Web',
        tools: [
            { id: 'web_search', label: 'web_search' },
            { id: 'web_read', label: 'web_read' },
        ],
    },
    {
        label: 'Document',
        tools: [
            { id: 'generate_pdf', label: 'generate_pdf' },
            { id: 'generate_markdown', label: 'generate_markdown' },
        ],
    },
    {
        label: 'Code',
        tools: [
            { id: 'execute_code', label: 'execute_code' },
        ],
    },
];

// ---------------------
// Category Suggestions
// ---------------------

const CATEGORY_SUGGESTIONS = [
    'Code Review',
    'Research',
    'Analysis',
    'Documentation',
    'Testing',
];

// ---------------------
// Props
// ---------------------

interface SkillEditorProps {
    skill: AgentSkill | null; // null = creating new
    onSave: () => void;
    onCancel: () => void;
}

// ---------------------
// SkillEditor Component
// ---------------------

export function SkillEditor({ skill, onSave, onCancel }: SkillEditorProps) {
    const isNew = skill === null;

    // ---------------------------
    // Form state
    // ---------------------------
    const [name, setName] = useState(skill?.name ?? '');
    const [description, setDescription] = useState(skill?.description ?? '');
    const [category, setCategory] = useState(skill?.category ?? '');
    const [promptSnippet, setPromptSnippet] = useState(skill?.prompt_snippet ?? '');
    const [additionalToolIds, setAdditionalToolIds] = useState<string[]>(
        skill?.additional_tool_ids ?? []
    );
    const [additionalMcpIds, setAdditionalMcpIds] = useState<string[]>(
        skill?.additional_mcp_ids ?? []
    );
    const [compatibleWithAll, setCompatibleWithAll] = useState(
        skill?.compatible_role_ids === null || skill?.compatible_role_ids === undefined
    );
    const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>(
        skill?.compatible_role_ids ?? []
    );

    // ---------------------------
    // Roles for compatible-roles picker
    // ---------------------------
    const [roles, setRoles] = useState<AgentRole[]>([]);
    const [rolesLoading, setRolesLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        async function fetchRoles() {
            try {
                const res = await fetch('/api/swarm/roles');
                if (res.ok) {
                    const data = await res.json();
                    if (!cancelled) setRoles(data.roles ?? []);
                }
            } catch {
                // Silently fail
            } finally {
                if (!cancelled) setRolesLoading(false);
            }
        }
        fetchRoles();
        return () => { cancelled = true; };
    }, []);

    // ---------------------------
    // Category suggestions (filtered)
    // ---------------------------
    const [showCategorySuggestions, setShowCategorySuggestions] = useState(false);

    const filteredCategorySuggestions = useMemo(() => {
        if (!category.trim()) return CATEGORY_SUGGESTIONS;
        const q = category.toLowerCase();
        return CATEGORY_SUGGESTIONS.filter((c) => c.toLowerCase().includes(q));
    }, [category]);

    // ---------------------------
    // Saving state
    // ---------------------------
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isValid = name.trim().length > 0 && promptSnippet.trim().length > 0;

    // ---------------------------
    // Save handler
    // ---------------------------

    const handleSave = async () => {
        if (!isValid || saving) return;
        setSaving(true);
        setError(null);

        const body = {
            name: name.trim(),
            description: description.trim() || null,
            category: category.trim() || null,
            prompt_snippet: promptSnippet,
            additional_tool_ids: additionalToolIds,
            additional_mcp_ids: additionalMcpIds,
            compatible_role_ids: compatibleWithAll ? null : selectedRoleIds,
            is_published: skill?.is_published ?? false,
        };

        try {
            const url = isNew
                ? '/api/swarm/skills'
                : `/api/swarm/skills/${skill.id}`;
            const method = isNew ? 'POST' : 'PUT';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || `Request failed (${res.status})`);
            }

            onSave();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to save skill');
        } finally {
            setSaving(false);
        }
    };

    // ---------------------------
    // Tool toggle helper
    // ---------------------------

    const toggleTool = (toolId: string) => {
        setAdditionalToolIds((prev) =>
            prev.includes(toolId)
                ? prev.filter((id) => id !== toolId)
                : [...prev, toolId]
        );
    };

    // ---------------------------
    // Role toggle helper
    // ---------------------------

    const toggleRole = (roleId: string) => {
        setSelectedRoleIds((prev) =>
            prev.includes(roleId)
                ? prev.filter((id) => id !== roleId)
                : [...prev, roleId]
        );
    };

    // ---------------------------
    // Render
    // ---------------------------

    return (
        <div className="min-h-screen w-full bg-[#0B1120]">
            {/* Background glow */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/5 rounded-full blur-3xl" />
                <div className="absolute top-20 right-1/4 w-96 h-96 bg-cyan-600/5 rounded-full blur-3xl" />
            </div>

            {/* Header */}
            <div className="relative z-10 border-b border-white/5 bg-slate-950/50 backdrop-blur-xl">
                <div className="container mx-auto px-6 py-5 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={onCancel}
                            className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                            title="Zuruck"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div>
                            <h1 className="text-2xl font-bold bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                                {isNew ? 'Neuer Skill' : 'Skill bearbeiten'}
                            </h1>
                            <p className="text-sm text-slate-500 mt-1">
                                {isNew
                                    ? 'Erstelle einen neuen Skill fur Agenten'
                                    : `Bearbeite "${skill.name}"`}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={handleSave}
                        disabled={!isValid || saving}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                            bg-gradient-to-r from-purple-600 to-cyan-600
                            hover:from-purple-500 hover:to-cyan-500
                            text-white font-medium text-sm
                            shadow-lg shadow-purple-900/20
                            transition-all duration-200 hover:scale-[1.02]
                            disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                    >
                        {saving ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Save className="w-4 h-4" />
                        )}
                        {isNew ? 'Erstellen' : 'Speichern'}
                    </button>
                </div>
            </div>

            {/* Content */}
            <div className="relative z-10 container mx-auto px-6 py-8 max-w-3xl">
                {error && (
                    <div className="mb-6 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-sm">
                        {error}
                    </div>
                )}

                <div className="space-y-6">
                    {/* ========================= */}
                    {/* Name */}
                    {/* ========================= */}
                    <div>
                        <label className="block text-xs font-medium text-slate-400 mb-2">
                            Name <span className="text-red-400">*</span>
                        </label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="z.B. Code Review Expert"
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl px-4 py-3
                                text-sm text-slate-200 placeholder:text-slate-600
                                focus:outline-none focus:border-cyan-500/50 transition-colors"
                        />
                    </div>

                    {/* ========================= */}
                    {/* Description */}
                    {/* ========================= */}
                    <div>
                        <label className="block text-xs font-medium text-slate-400 mb-2">
                            Beschreibung
                        </label>
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Kurze Beschreibung, was dieser Skill tut..."
                            rows={3}
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl px-4 py-3
                                text-sm text-slate-200 placeholder:text-slate-600 resize-none
                                focus:outline-none focus:border-cyan-500/50 transition-colors"
                        />
                    </div>

                    {/* ========================= */}
                    {/* Category */}
                    {/* ========================= */}
                    <div className="relative">
                        <label className="block text-xs font-medium text-slate-400 mb-2">
                            Kategorie
                        </label>
                        <input
                            type="text"
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            onFocus={() => setShowCategorySuggestions(true)}
                            onBlur={() => {
                                // Delay to allow clicking on a suggestion
                                setTimeout(() => setShowCategorySuggestions(false), 200);
                            }}
                            placeholder="z.B. Code Review, Research, Testing..."
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl px-4 py-3
                                text-sm text-slate-200 placeholder:text-slate-600
                                focus:outline-none focus:border-cyan-500/50 transition-colors"
                        />
                        {/* Suggestion dropdown */}
                        {showCategorySuggestions && filteredCategorySuggestions.length > 0 && (
                            <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-[#1a1d21] border border-[#2d3136] rounded-xl overflow-hidden shadow-lg shadow-black/30">
                                {filteredCategorySuggestions.map((suggestion) => (
                                    <button
                                        key={suggestion}
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => {
                                            setCategory(suggestion);
                                            setShowCategorySuggestions(false);
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-sm text-slate-300
                                            hover:bg-white/5 transition-colors"
                                    >
                                        {suggestion}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* ========================= */}
                    {/* Prompt Snippet */}
                    {/* ========================= */}
                    <div>
                        <label className="block text-xs font-medium text-slate-400 mb-2">
                            Prompt Snippet <span className="text-red-400">*</span>
                        </label>
                        <div className="flex items-start gap-2 mb-2 px-3 py-2 rounded-lg bg-cyan-500/5 border border-cyan-500/10">
                            <Info className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
                            <p className="text-[11px] text-cyan-300/80 leading-relaxed">
                                This text will be added to the agent&apos;s system prompt when this skill is assigned.
                            </p>
                        </div>
                        <textarea
                            value={promptSnippet}
                            onChange={(e) => setPromptSnippet(e.target.value)}
                            placeholder="You are an expert at..."
                            rows={8}
                            className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl px-4 py-3
                                text-sm text-slate-200 placeholder:text-slate-600 resize-y font-mono
                                focus:outline-none focus:border-cyan-500/50 transition-colors"
                        />
                    </div>

                    {/* ========================= */}
                    {/* Additional Tools */}
                    {/* ========================= */}
                    <div>
                        <label className="block text-xs font-medium text-slate-400 mb-3">
                            Additional Tools
                        </label>
                        <div className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-4 space-y-4">
                            {TOOL_GROUPS.map((group) => (
                                <div key={group.label}>
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-2">
                                        {group.label}
                                    </p>
                                    <div className="grid grid-cols-2 gap-1">
                                        {group.tools.map((tool) => (
                                            <label
                                                key={tool.id}
                                                className="flex items-center gap-2.5 py-1.5 px-2 rounded-lg
                                                    cursor-pointer hover:bg-white/5 transition-colors group"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={additionalToolIds.includes(tool.id)}
                                                    onChange={() => toggleTool(tool.id)}
                                                    className="w-3.5 h-3.5 rounded border-slate-600 bg-[#151921]
                                                        text-cyan-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                                                />
                                                <span className="text-xs text-slate-400 group-hover:text-slate-300 transition-colors font-mono">
                                                    {tool.label}
                                                </span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* ========================= */}
                    {/* Additional MCPs (V3 / M3b-2) */}
                    {/* ========================= */}
                    <div>
                        <label className="block text-xs font-medium text-slate-400 mb-2 flex items-center gap-2">
                            <Plug className="w-3.5 h-3.5 text-cyan-400" />
                            Zusaetzliche MCPs
                            <span className="text-[10px] text-slate-500">
                                ({additionalMcpIds.length} ausgewaehlt)
                            </span>
                        </label>
                        <p className="text-[11px] text-slate-500 mb-3">
                            Diese MCPs werden zur Verfuegung gestellt, sobald diese Skill aktiv ist
                            (additiv zu den Role-MCPs).
                        </p>
                        <div className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-4">
                            <McpMultiSelect
                                value={additionalMcpIds}
                                onChange={setAdditionalMcpIds}
                            />
                        </div>
                    </div>

                    {/* ========================= */}
                    {/* Compatible Roles */}
                    {/* ========================= */}
                    <div>
                        <label className="block text-xs font-medium text-slate-400 mb-3">
                            Kompatible Rollen
                        </label>
                        <div className="bg-[#1a1d21] border border-[#2d3136] rounded-xl p-4 space-y-4">
                            {/* Toggle: compatible with all */}
                            <label className="flex items-center gap-3 cursor-pointer group">
                                <input
                                    type="checkbox"
                                    checked={compatibleWithAll}
                                    onChange={(e) => setCompatibleWithAll(e.target.checked)}
                                    className="w-3.5 h-3.5 rounded border-slate-600 bg-[#151921]
                                        text-cyan-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                                />
                                <span className="text-sm text-slate-300 group-hover:text-slate-200 transition-colors">
                                    Kompatibel mit allen Rollen
                                </span>
                            </label>

                            {/* Role checkboxes (when not compatible-with-all) */}
                            {!compatibleWithAll && (
                                <div className="pt-2 border-t border-white/5">
                                    {rolesLoading ? (
                                        <div className="flex items-center gap-2 py-2">
                                            <Loader2 className="w-4 h-4 text-slate-500 animate-spin" />
                                            <span className="text-xs text-slate-500">Rollen laden...</span>
                                        </div>
                                    ) : roles.length === 0 ? (
                                        <p className="text-xs text-slate-500 italic py-2">
                                            Keine Rollen vorhanden. Erstelle zuerst Rollen.
                                        </p>
                                    ) : (
                                        <div className="space-y-1">
                                            {roles.map((role) => (
                                                <label
                                                    key={role.id}
                                                    className="flex items-center gap-2.5 py-1.5 px-2 rounded-lg
                                                        cursor-pointer hover:bg-white/5 transition-colors group"
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedRoleIds.includes(role.id)}
                                                        onChange={() => toggleRole(role.id)}
                                                        className="w-3.5 h-3.5 rounded border-slate-600 bg-[#151921]
                                                            text-cyan-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                                                    />
                                                    <span className="flex items-center gap-2">
                                                        {role.icon_emoji && (
                                                            <span className="text-sm">{role.icon_emoji}</span>
                                                        )}
                                                        <span className="text-xs text-slate-400 group-hover:text-slate-300 transition-colors">
                                                            {role.name}
                                                        </span>
                                                        {role.description && (
                                                            <span className="text-[10px] text-slate-600 truncate max-w-[200px]">
                                                                - {role.description}
                                                            </span>
                                                        )}
                                                    </span>
                                                </label>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
