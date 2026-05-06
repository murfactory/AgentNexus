'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { SwarmWorkspace } from '@/features/swarm/lib/types';
import { SWARM_ROLES } from '@/features/swarm/lib/types';
import { Loader2, Plus, Trash2, Clock, Users, Zap, Sparkles } from 'lucide-react';
import type { SwarmAgentRole } from '@/features/swarm/lib/types';
import type { InputValues } from '@/features/swarm/lib/types-v2';
import { TemplatePickerModal } from './template-picker-modal';

const ROLE_PILL_STYLES: Record<SwarmAgentRole, string> = {
    coordinator: 'bg-purple-500/5 text-purple-400 border-purple-500/20',
    builder: 'bg-cyan-500/5 text-cyan-400 border-cyan-500/20',
    scout: 'bg-amber-500/5 text-amber-400 border-amber-500/20',
    reviewer: 'bg-emerald-500/5 text-emerald-400 border-emerald-500/20',
};

interface WorkspaceListProps {
    onSelect: (swarmId: string) => void;
    onNew: () => void;
    /**
     * V3/M2b-1: id is now the SwarmTeamTemplates UUID (never null). The parent
     * direct-launches via POST /api/swarm/v2 with template_id + input_values
     * and routes to the dashboard. Type stays permissive (string | null) for
     * back-compat with the old Free-Form-via-null callsite.
     */
    onPickPreset?: (preset: string | null, inputValues: InputValues) => void;
    onManageRoles?: () => void;
    onManageSkills?: () => void;
}

const STATUS_STYLES: Record<string, { bg: string; text: string; dot: string }> = {
    setup: { bg: 'bg-slate-500/10', text: 'text-slate-400', dot: 'bg-slate-400' },
    running: { bg: 'bg-cyan-500/10', text: 'text-cyan-400', dot: 'bg-cyan-400 animate-pulse' },
    paused: { bg: 'bg-amber-500/10', text: 'text-amber-400', dot: 'bg-amber-400' },
    completed: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', dot: 'bg-emerald-400' },
    failed: { bg: 'bg-red-500/10', text: 'text-red-400', dot: 'bg-red-400' },
};

export function WorkspaceList({ onSelect, onNew, onPickPreset, onManageRoles, onManageSkills }: WorkspaceListProps) {
    const router = useRouter();
    const params = useParams<{ locale?: string }>();
    const locale = params?.locale ?? 'de';
    const [workspaces, setWorkspaces] = useState<(SwarmWorkspace & { agent_count?: number; task_count?: number })[]>([]);
    const [loading, setLoading] = useState(true);
    const [pickerOpen, setPickerOpen] = useState(false);

    const openPicker = () => setPickerOpen(true);
    const closePicker = () => setPickerOpen(false);

    const handlePickPreset = (preset: string | null, inputValues: InputValues) => {
        setPickerOpen(false);
        onPickPreset?.(preset, inputValues);
    };

    const handleStartBlank = () => {
        setPickerOpen(false);
        onNew();
    };

    useEffect(() => {
        fetchWorkspaces();
    }, []);

    const fetchWorkspaces = async () => {
        try {
            const res = await fetch('/api/swarm/v2');
            const data = await res.json();
            setWorkspaces(data.workspaces || []);
        } catch {
            // Table might not exist yet
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        if (!confirm('Swarm Workspace wirklich löschen?')) return;
        await fetch(`/api/swarm/v2/${id}`, { method: 'DELETE' });
        setWorkspaces(prev => prev.filter(w => w.id !== id));
    };

    const formatTime = (dateStr: string) => {
        const d = new Date(dateStr);
        const now = new Date();
        const diff = now.getTime() - d.getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'gerade eben';
        if (mins < 60) return `vor ${mins}m`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `vor ${hours}h`;
        const days = Math.floor(hours / 24);
        return `vor ${days}d`;
    };

    return (
        <div className="min-h-screen w-full bg-[#0B1120]">
            <TemplatePickerModal
                open={pickerOpen}
                onClose={closePicker}
                onPickPreset={handlePickPreset}
                onStartBlank={handleStartBlank}
            />
            {/* Background glow */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/5 rounded-full blur-3xl" />
                <div className="absolute top-20 right-1/4 w-96 h-96 bg-cyan-600/5 rounded-full blur-3xl" />
            </div>

            {/* Header */}
            <div className="relative z-10 border-b border-white/5 bg-slate-950/50 backdrop-blur-xl">
                <div className="container mx-auto px-6 py-5 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div>
                            <h1 className="text-2xl font-bold bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                                Swarm Command Center
                            </h1>
                            <p className="text-sm text-slate-500 mt-1">
                                Multi-Agent Orchestrierung mit koordinierten KI-Teams
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {onManageRoles && (
                            <button
                                onClick={onManageRoles}
                                className="flex items-center gap-2 px-4 py-2.5 rounded-xl
                                    bg-slate-800/50 hover:bg-slate-700/50
                                    text-slate-400 hover:text-white text-sm
                                    border border-white/5 hover:border-white/10
                                    transition-all duration-200"
                            >
                                Rollen
                            </button>
                        )}
                        {onManageSkills && (
                            <button
                                onClick={onManageSkills}
                                className="flex items-center gap-2 px-4 py-2.5 rounded-xl
                                    bg-slate-800/50 hover:bg-slate-700/50
                                    text-slate-400 hover:text-white text-sm
                                    border border-white/5 hover:border-white/10
                                    transition-all duration-200"
                            >
                                Skills
                            </button>
                        )}
                        <button
                            onClick={() => router.push(`/${locale}/swarm/skill-learnings`)}
                            className="flex items-center gap-2 px-4 py-2.5 rounded-xl
                                bg-slate-800/50 hover:bg-slate-700/50
                                text-slate-400 hover:text-white text-sm
                                border border-white/5 hover:border-white/10
                                transition-all duration-200"
                            title="Skill-Learnings — KI-Vorschläge zur Akzeptanz"
                        >
                            <Sparkles className="w-3.5 h-3.5" />
                            Skill-Learnings
                        </button>
                        <button
                            onClick={openPicker}
                            className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                                bg-gradient-to-r from-purple-600 to-cyan-600
                                hover:from-purple-500 hover:to-cyan-500
                                text-white font-medium text-sm
                                shadow-lg shadow-purple-900/20
                                transition-all duration-200 hover:scale-[1.02]"
                        >
                            <Plus className="w-4 h-4" />
                            Neuer Swarm
                        </button>
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="relative z-10 container mx-auto px-6 py-8">
                {loading ? (
                    <div className="flex items-center justify-center py-32">
                        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
                    </div>
                ) : workspaces.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-32 text-center">
                        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-600/20 to-cyan-600/20 border border-white/5 flex items-center justify-center mb-6">
                            <Zap className="w-10 h-10 text-cyan-500" />
                        </div>
                        <h2 className="text-xl font-semibold text-slate-200 mb-2">
                            Noch keine Swarms
                        </h2>
                        <p className="text-slate-500 max-w-md mb-6">
                            Starte deinen ersten Agent Swarm – definiere eine Mission, stelle dein Team zusammen
                            und lass koordinierte KI-Agenten parallel arbeiten.
                        </p>
                        <button
                            onClick={openPicker}
                            className="flex items-center gap-2 px-6 py-3 rounded-xl
                                bg-gradient-to-r from-purple-600 to-cyan-600
                                text-white font-medium
                                shadow-lg shadow-purple-900/20
                                hover:scale-[1.02] transition-all"
                        >
                            <Plus className="w-5 h-5" />
                            Ersten Swarm erstellen
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {workspaces.map(ws => {
                            const statusStyle = STATUS_STYLES[ws.status] || STATUS_STYLES.setup;
                            return (
                                <div
                                    key={ws.id}
                                    onClick={() => onSelect(ws.id)}
                                    className="group relative bg-[#1a1d21] border border-[#2d3136] rounded-xl p-5
                                        cursor-pointer hover:border-cyan-500/30 hover:bg-[#1e2127]
                                        transition-all duration-200"
                                >
                                    {/* Delete button */}
                                    <button
                                        onClick={(e) => handleDelete(e, ws.id)}
                                        className="absolute top-3 right-3 opacity-0 group-hover:opacity-100
                                            p-1.5 rounded-lg hover:bg-red-500/10 text-slate-500 hover:text-red-400
                                            transition-all"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Status badge */}
                                    <div className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider mb-3 ${statusStyle.bg} ${statusStyle.text}`}>
                                        <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`} />
                                        {ws.status}
                                    </div>

                                    {/* Name & Mission */}
                                    <h3 className="text-sm font-semibold text-slate-200 mb-1 line-clamp-1">
                                        {ws.name}
                                    </h3>
                                    <p className="text-xs text-slate-500 line-clamp-2 mb-4 min-h-[2rem]">
                                        {ws.mission}
                                    </p>

                                    {/* Team composition pills */}
                                    <div className="flex flex-wrap gap-1.5 mb-4">
                                        {Object.entries(ws.team_config || {}).map(([role, count]) => {
                                            if (!count) return null;
                                            const meta = SWARM_ROLES[role as keyof typeof SWARM_ROLES];
                                            if (!meta) return null;
                                            return (
                                                <span
                                                    key={role}
                                                    className={`text-[10px] px-2 py-0.5 rounded-full border
                                                        ${ROLE_PILL_STYLES[role as SwarmAgentRole] || ''}`}
                                                >
                                                    {meta.icon} {count}× {meta.label}
                                                </span>
                                            );
                                        })}
                                    </div>

                                    {/* Footer */}
                                    <div className="flex items-center gap-4 text-[10px] text-slate-600">
                                        <span className="flex items-center gap-1">
                                            <Users className="w-3 h-3" />
                                            {(ws as any).agent_count ?? '–'} Agents
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <Clock className="w-3 h-3" />
                                            {formatTime(ws.created_at)}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
