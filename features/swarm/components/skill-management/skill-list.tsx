'use client';

import React, { useEffect, useState, useMemo } from 'react';
import type { AgentSkill } from '@/features/swarm/lib/types-v2';
import {
    ArrowLeft,
    Plus,
    Loader2,
    Zap,
    Search,
    Pencil,
    Trash2,
    Eye,
    EyeOff,
    Wrench,
} from 'lucide-react';
import { SkillEditor } from './skill-editor';

// ---------------------
// Category Color Mapping
// ---------------------

const CATEGORY_COLORS: Record<string, string> = {
    'Code Review': 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    'Research': 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    'Analysis': 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    'Documentation': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    'Testing': 'bg-rose-500/20 text-rose-300 border-rose-500/30',
};

const FALLBACK_CATEGORY_COLOR = 'bg-slate-500/20 text-slate-300 border-slate-500/30';

function getCategoryColor(category: string | null): string {
    if (!category) return FALLBACK_CATEGORY_COLOR;
    return CATEGORY_COLORS[category] ?? FALLBACK_CATEGORY_COLOR;
}

// ---------------------
// Props
// ---------------------

interface SkillListProps {
    onBack: () => void;
}

// ---------------------
// SkillList Component
// ---------------------

export function SkillList({ onBack }: SkillListProps) {
    const [skills, setSkills] = useState<AgentSkill[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [editingSkill, setEditingSkill] = useState<AgentSkill | null | undefined>(undefined);
    // undefined = no editor open, null = creating new, AgentSkill = editing existing

    // ---------------------------
    // Fetch skills
    // ---------------------------

    const fetchSkills = async () => {
        try {
            const res = await fetch('/api/swarm/skills');
            const data = await res.json();
            setSkills(data.skills ?? []);
        } catch {
            // API might not be ready yet
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSkills();
    }, []);

    // ---------------------------
    // Filtered & grouped skills
    // ---------------------------

    const filteredSkills = useMemo(() => {
        if (!searchQuery.trim()) return skills;
        const q = searchQuery.toLowerCase();
        return skills.filter(
            (s) =>
                s.name.toLowerCase().includes(q) ||
                (s.description?.toLowerCase().includes(q)) ||
                (s.category?.toLowerCase().includes(q))
        );
    }, [skills, searchQuery]);

    const groupedSkills = useMemo(() => {
        const groups: Record<string, AgentSkill[]> = {};
        for (const skill of filteredSkills) {
            const cat = skill.category || 'Uncategorized';
            if (!groups[cat]) groups[cat] = [];
            groups[cat].push(skill);
        }
        // Sort categories alphabetically, but "Uncategorized" last
        const sorted = Object.entries(groups).sort(([a], [b]) => {
            if (a === 'Uncategorized') return 1;
            if (b === 'Uncategorized') return -1;
            return a.localeCompare(b);
        });
        return sorted;
    }, [filteredSkills]);

    // ---------------------------
    // Actions
    // ---------------------------

    const handleDelete = async (e: React.MouseEvent, skill: AgentSkill) => {
        e.stopPropagation();
        if (!confirm(`Skill "${skill.name}" wirklich loschen?`)) return;
        try {
            await fetch(`/api/swarm/skills/${skill.id}`, { method: 'DELETE' });
            setSkills((prev) => prev.filter((s) => s.id !== skill.id));
        } catch {
            // Silently fail
        }
    };

    const handleTogglePublish = async (e: React.MouseEvent, skill: AgentSkill) => {
        e.stopPropagation();
        try {
            await fetch(`/api/swarm/skills/${skill.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_published: !skill.is_published }),
            });
            setSkills((prev) =>
                prev.map((s) =>
                    s.id === skill.id ? { ...s, is_published: !s.is_published } : s
                )
            );
        } catch {
            // Silently fail
        }
    };

    const handleEditorSave = () => {
        setEditingSkill(undefined);
        setLoading(true);
        fetchSkills();
    };

    const handleEditorCancel = () => {
        setEditingSkill(undefined);
    };

    // ---------------------------
    // Render: Editor overlay
    // ---------------------------

    if (editingSkill !== undefined) {
        return (
            <SkillEditor
                skill={editingSkill}
                onSave={handleEditorSave}
                onCancel={handleEditorCancel}
            />
        );
    }

    // ---------------------------
    // Render: Skill List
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
                            onClick={onBack}
                            className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                            title="Zuruck"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div>
                            <h1 className="text-2xl font-bold bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                                Agent Skills
                            </h1>
                            <p className="text-sm text-slate-500 mt-1">
                                Prompt-Snippets und Tools, die Agenten als Skills zugewiesen werden
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() => setEditingSkill(null)}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                            bg-gradient-to-r from-purple-600 to-cyan-600
                            hover:from-purple-500 hover:to-cyan-500
                            text-white font-medium text-sm
                            shadow-lg shadow-purple-900/20
                            transition-all duration-200 hover:scale-[1.02]"
                    >
                        <Plus className="w-4 h-4" />
                        Neuer Skill
                    </button>
                </div>
            </div>

            {/* Search bar */}
            <div className="relative z-10 container mx-auto px-6 pt-6">
                <div className="relative max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input
                        type="text"
                        placeholder="Skills durchsuchen..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl pl-10 pr-4 py-2.5
                            text-sm text-slate-200 placeholder:text-slate-600
                            focus:outline-none focus:border-cyan-500/50 transition-colors"
                    />
                </div>
            </div>

            {/* Content */}
            <div className="relative z-10 container mx-auto px-6 py-6">
                {loading ? (
                    <div className="flex items-center justify-center py-32">
                        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
                    </div>
                ) : filteredSkills.length === 0 && skills.length === 0 ? (
                    /* Empty state: no skills at all */
                    <div className="flex flex-col items-center justify-center py-32 text-center">
                        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-600/20 to-cyan-600/20 border border-white/5 flex items-center justify-center mb-6">
                            <Zap className="w-10 h-10 text-cyan-500" />
                        </div>
                        <h2 className="text-xl font-semibold text-slate-200 mb-2">
                            Noch keine Skills
                        </h2>
                        <p className="text-slate-500 max-w-md mb-6">
                            Skills erweitern Agenten um spezielle Prompt-Snippets und Tools.
                            Erstelle deinen ersten Skill, um ihn Agenten zuzuweisen.
                        </p>
                        <button
                            onClick={() => setEditingSkill(null)}
                            className="flex items-center gap-2 px-6 py-3 rounded-xl
                                bg-gradient-to-r from-purple-600 to-cyan-600
                                text-white font-medium
                                shadow-lg shadow-purple-900/20
                                hover:scale-[1.02] transition-all"
                        >
                            <Plus className="w-5 h-5" />
                            Ersten Skill erstellen
                        </button>
                    </div>
                ) : filteredSkills.length === 0 ? (
                    /* Empty state: no matching results */
                    <div className="flex flex-col items-center justify-center py-32 text-center">
                        <Search className="w-10 h-10 text-slate-600 mb-4" />
                        <h2 className="text-lg font-semibold text-slate-300 mb-1">
                            Keine Ergebnisse
                        </h2>
                        <p className="text-slate-500 text-sm">
                            Keine Skills gefunden fur &quot;{searchQuery}&quot;
                        </p>
                    </div>
                ) : (
                    /* Grouped skill cards */
                    <div className="space-y-8">
                        {groupedSkills.map(([category, categorySkills]) => (
                            <div key={category}>
                                {/* Category header */}
                                <div className="flex items-center gap-3 mb-4">
                                    <span
                                        className={`text-xs font-medium px-2.5 py-1 rounded-full border ${getCategoryColor(
                                            category === 'Uncategorized' ? null : category
                                        )}`}
                                    >
                                        {category}
                                    </span>
                                    <span className="text-[10px] text-slate-600 uppercase tracking-wider">
                                        {categorySkills.length} {categorySkills.length === 1 ? 'Skill' : 'Skills'}
                                    </span>
                                    <div className="flex-1 border-t border-white/5" />
                                </div>

                                {/* Skill cards grid */}
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {categorySkills.map((skill) => (
                                        <div
                                            key={skill.id}
                                            onClick={() => setEditingSkill(skill)}
                                            className="group relative bg-[#1a1d21] border border-[#2d3136] rounded-xl p-5
                                                cursor-pointer hover:border-cyan-500/30 hover:bg-[#1e2127]
                                                transition-all duration-200"
                                        >
                                            {/* Action buttons (top-right) */}
                                            <div className="absolute top-3 right-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                                <button
                                                    onClick={(e) => handleTogglePublish(e, skill)}
                                                    className="p-1.5 rounded-lg hover:bg-white/5 text-slate-500 hover:text-amber-400 transition-all"
                                                    title={skill.is_published ? 'Unpublish' : 'Publish'}
                                                >
                                                    {skill.is_published ? (
                                                        <EyeOff className="w-3.5 h-3.5" />
                                                    ) : (
                                                        <Eye className="w-3.5 h-3.5" />
                                                    )}
                                                </button>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setEditingSkill(skill);
                                                    }}
                                                    className="p-1.5 rounded-lg hover:bg-white/5 text-slate-500 hover:text-cyan-400 transition-all"
                                                    title="Edit"
                                                >
                                                    <Pencil className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    onClick={(e) => handleDelete(e, skill)}
                                                    className="p-1.5 rounded-lg hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-all"
                                                    title="Delete"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>

                                            {/* Category badge + publish indicator */}
                                            <div className="flex items-center gap-2 mb-3">
                                                <span
                                                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${getCategoryColor(
                                                        skill.category
                                                    )}`}
                                                >
                                                    {skill.category || 'Uncategorized'}
                                                </span>
                                                {skill.is_published && (
                                                    <span className="text-[10px] text-emerald-400 font-medium">
                                                        Published
                                                    </span>
                                                )}
                                            </div>

                                            {/* Skill name */}
                                            <h3 className="text-sm font-semibold text-slate-200 mb-1 line-clamp-1">
                                                {skill.name}
                                            </h3>

                                            {/* Description */}
                                            <p className="text-xs text-slate-500 line-clamp-2 mb-4 min-h-[2rem]">
                                                {skill.description || 'No description'}
                                            </p>

                                            {/* Footer: tool count */}
                                            <div className="flex items-center gap-4 text-[10px] text-slate-600 pt-2 border-t border-white/5">
                                                <span className="flex items-center gap-1">
                                                    <Wrench className="w-3 h-3" />
                                                    {skill.additional_tool_ids.length} Additional{' '}
                                                    {skill.additional_tool_ids.length === 1 ? 'Tool' : 'Tools'}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
