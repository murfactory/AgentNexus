'use client';

import React, { useEffect, useState } from 'react';
import type { AgentRole } from '@/features/swarm/lib/types-v2';
import {
    ArrowLeft,
    Plus,
    Pencil,
    Trash2,
    Globe,
    Loader2,
    Wrench,
    Shield,
} from 'lucide-react';
import { RoleEditor } from './role-editor';

// ---------------------
// Color Mapping
// ---------------------

const COLOR_MAP: Record<string, { border: string; dot: string; text: string }> = {
    purple:  { border: 'border-l-purple-500',  dot: 'bg-purple-500',  text: 'text-purple-400' },
    cyan:    { border: 'border-l-cyan-500',    dot: 'bg-cyan-500',    text: 'text-cyan-400' },
    amber:   { border: 'border-l-amber-500',   dot: 'bg-amber-500',   text: 'text-amber-400' },
    emerald: { border: 'border-l-emerald-500', dot: 'bg-emerald-500', text: 'text-emerald-400' },
    rose:    { border: 'border-l-rose-500',    dot: 'bg-rose-500',    text: 'text-rose-400' },
    slate:   { border: 'border-l-slate-500',   dot: 'bg-slate-500',   text: 'text-slate-400' },
    blue:    { border: 'border-l-blue-500',    dot: 'bg-blue-500',    text: 'text-blue-400' },
    indigo:  { border: 'border-l-indigo-500',  dot: 'bg-indigo-500',  text: 'text-indigo-400' },
    pink:    { border: 'border-l-pink-500',    dot: 'bg-pink-500',    text: 'text-pink-400' },
    orange:  { border: 'border-l-orange-500',  dot: 'bg-orange-500',  text: 'text-orange-400' },
};

function getColorStyle(color: string) {
    return COLOR_MAP[color] ?? COLOR_MAP.slate;
}

// ---------------------
// Props
// ---------------------

interface RoleListProps {
    onBack: () => void;
}

// ---------------------
// Component
// ---------------------

export function RoleList({ onBack }: RoleListProps) {
    const [roles, setRoles] = useState<AgentRole[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingRole, setEditingRole] = useState<AgentRole | null | undefined>(undefined);
    // undefined = not editing, null = creating new, AgentRole = editing existing

    useEffect(() => {
        fetchRoles();
    }, []);

    const fetchRoles = async () => {
        try {
            const res = await fetch('/api/swarm/roles');
            const data = await res.json();
            setRoles(data.roles || []);
        } catch {
            // API might not be ready
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        if (!confirm('Rolle wirklich loeschen?')) return;
        try {
            await fetch(`/api/swarm/roles/${id}`, { method: 'DELETE' });
            setRoles(prev => prev.filter(r => r.id !== id));
        } catch {
            // Ignore
        }
    };

    const handleTogglePublish = async (e: React.MouseEvent, role: AgentRole) => {
        e.stopPropagation();
        try {
            await fetch(`/api/swarm/roles/${role.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_published: !role.is_published }),
            });
            setRoles(prev =>
                prev.map(r => (r.id === role.id ? { ...r, is_published: !r.is_published } : r))
            );
        } catch {
            // Ignore
        }
    };

    const handleEditorSave = () => {
        setEditingRole(undefined);
        fetchRoles();
    };

    const handleEditorCancel = () => {
        setEditingRole(undefined);
    };

    // --- Categorize roles ---
    const systemRoles = roles.filter(r => r.is_system);
    const myRoles = roles.filter(r => !r.is_system && !r.is_published);
    const sharedRoles = roles.filter(r => !r.is_system && r.is_published);

    // --- If editor is open ---
    if (editingRole !== undefined) {
        return (
            <RoleEditor
                role={editingRole}
                onSave={handleEditorSave}
                onCancel={handleEditorCancel}
            />
        );
    }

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
                            title="Zurueck"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div>
                            <h1 className="text-2xl font-bold bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                                Agent Rollen
                            </h1>
                            <p className="text-sm text-slate-500 mt-1">
                                Rollen definieren Faehigkeiten, Tools und Verhalten deiner Agenten
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() => setEditingRole(null)}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                            bg-gradient-to-r from-purple-600 to-cyan-600
                            hover:from-purple-500 hover:to-cyan-500
                            text-white font-medium text-sm
                            shadow-lg shadow-purple-900/20
                            transition-all duration-200 hover:scale-[1.02]"
                    >
                        <Plus className="w-4 h-4" />
                        Neue Rolle
                    </button>
                </div>
            </div>

            {/* Content */}
            <div className="relative z-10 container mx-auto px-6 py-8">
                {loading ? (
                    <div className="flex items-center justify-center py-32">
                        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
                    </div>
                ) : roles.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-32 text-center">
                        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-600/20 to-cyan-600/20 border border-white/5 flex items-center justify-center mb-6">
                            <Shield className="w-10 h-10 text-cyan-500" />
                        </div>
                        <h2 className="text-xl font-semibold text-slate-200 mb-2">
                            Noch keine Rollen
                        </h2>
                        <p className="text-slate-500 max-w-md mb-6">
                            Erstelle deine erste Agent-Rolle mit individuellen Tools, Berechtigungen und
                            System-Prompt, um spezialisierte KI-Agenten zu konfigurieren.
                        </p>
                        <button
                            onClick={() => setEditingRole(null)}
                            className="flex items-center gap-2 px-6 py-3 rounded-xl
                                bg-gradient-to-r from-purple-600 to-cyan-600
                                text-white font-medium
                                shadow-lg shadow-purple-900/20
                                hover:scale-[1.02] transition-all"
                        >
                            <Plus className="w-5 h-5" />
                            Erste Rolle erstellen
                        </button>
                    </div>
                ) : (
                    <div className="space-y-10">
                        {/* System-Rollen */}
                        {systemRoles.length > 0 && (
                            <RoleSection
                                title="System-Rollen"
                                subtitle="Vordefinierte Rollen, nicht editierbar"
                                roles={systemRoles}
                                onEdit={setEditingRole}
                                onDelete={handleDelete}
                                onTogglePublish={handleTogglePublish}
                                isSystem
                            />
                        )}

                        {/* Meine Rollen */}
                        {myRoles.length > 0 && (
                            <RoleSection
                                title="Meine Rollen"
                                subtitle="Eigene, private Rollen"
                                roles={myRoles}
                                onEdit={setEditingRole}
                                onDelete={handleDelete}
                                onTogglePublish={handleTogglePublish}
                            />
                        )}

                        {/* Geteilte Rollen */}
                        {sharedRoles.length > 0 && (
                            <RoleSection
                                title="Geteilte Rollen"
                                subtitle="Veroeffentlichte Rollen fuer das Team"
                                roles={sharedRoles}
                                onEdit={setEditingRole}
                                onDelete={handleDelete}
                                onTogglePublish={handleTogglePublish}
                            />
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

// ---------------------
// Role Section
// ---------------------

function RoleSection({
    title,
    subtitle,
    roles,
    onEdit,
    onDelete,
    onTogglePublish,
    isSystem = false,
}: {
    title: string;
    subtitle: string;
    roles: AgentRole[];
    onEdit: (role: AgentRole) => void;
    onDelete: (e: React.MouseEvent, id: string) => void;
    onTogglePublish: (e: React.MouseEvent, role: AgentRole) => void;
    isSystem?: boolean;
}) {
    return (
        <div>
            <div className="mb-4">
                <h2 className="text-lg font-semibold text-slate-200">{title}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {roles.map(role => (
                    <RoleCard
                        key={role.id}
                        role={role}
                        isSystem={isSystem}
                        onEdit={() => onEdit(role)}
                        onDelete={(e) => onDelete(e, role.id)}
                        onTogglePublish={(e) => onTogglePublish(e, role)}
                    />
                ))}
            </div>
        </div>
    );
}

// ---------------------
// Role Card
// ---------------------

function RoleCard({
    role,
    isSystem,
    onEdit,
    onDelete,
    onTogglePublish,
}: {
    role: AgentRole;
    isSystem: boolean;
    onEdit: () => void;
    onDelete: (e: React.MouseEvent) => void;
    onTogglePublish: (e: React.MouseEvent) => void;
}) {
    const colorStyle = getColorStyle(role.color);
    const toolCount = role.tool_ids?.length ?? 0;

    return (
        <div
            onClick={onEdit}
            className={`group relative bg-[#1a1d21] border border-[#2d3136] rounded-xl p-5
                cursor-pointer hover:border-cyan-500/30 hover:bg-[#1e2127]
                transition-all duration-200 border-l-4 ${colorStyle.border}`}
        >
            {/* Actions (top-right) */}
            <div className="absolute top-3 right-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                <button
                    onClick={(e) => { e.stopPropagation(); onEdit(); }}
                    className="p-1.5 rounded-lg hover:bg-white/5 text-slate-500 hover:text-cyan-400 transition-all"
                    title="Bearbeiten"
                >
                    <Pencil className="w-3.5 h-3.5" />
                </button>
                {!isSystem && (
                    <button
                        onClick={onTogglePublish}
                        className={`p-1.5 rounded-lg hover:bg-white/5 transition-all
                            ${role.is_published
                                ? 'text-emerald-400 hover:text-emerald-300'
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                        title={role.is_published ? 'Veroeffentlichung zuruecknehmen' : 'Veroeffentlichen'}
                    >
                        <Globe className="w-3.5 h-3.5" />
                    </button>
                )}
                {!isSystem && (
                    <button
                        onClick={onDelete}
                        className="p-1.5 rounded-lg hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-all"
                        title="Loeschen"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                    </button>
                )}
            </div>

            {/* Icon + Name */}
            <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center text-lg flex-shrink-0">
                    {role.icon_emoji || (
                        <Shield className="w-5 h-5 text-slate-500" />
                    )}
                </div>
                <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-200 truncate">
                        {role.name}
                    </h3>
                    {role.is_system && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-500 font-medium">
                            System
                        </span>
                    )}
                    {role.is_published && !role.is_system && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-medium">
                            Veroeffentlicht
                        </span>
                    )}
                </div>
            </div>

            {/* Description */}
            <p className="text-xs text-slate-500 line-clamp-2 mb-4 min-h-[2rem]">
                {role.description || 'Keine Beschreibung'}
            </p>

            {/* Footer: Tool count + color dot */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                    <Wrench className="w-3 h-3 text-slate-600" />
                    <span className="text-[10px] text-slate-500">
                        {toolCount} {toolCount === 1 ? 'Tool' : 'Tools'}
                    </span>
                </div>
                <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${colorStyle.dot}`} />
                    <span className="text-[10px] text-slate-600 capitalize">{role.color}</span>
                </div>
            </div>
        </div>
    );
}
