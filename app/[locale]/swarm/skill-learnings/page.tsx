'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Sparkles, Check, X, Pencil } from 'lucide-react';
import { TileGuard } from '@/shared/components/tile-guard';
import { usePageTitle } from '@/shared/components/page-title';
import { SkillLearningCard } from '@/features/swarm/components/skill-learning-card';
import { SkillLearningDiff } from '@/features/swarm/components/skill-learning-diff';
import type { SkillVersion } from '@/features/swarm/lib/types-v3';

// =============================================
// /swarm/skill-learnings — Approval-Inbox (M4-1)
// =============================================
// Lists open `proposed` SkillVersions for the current user. Click on a
// card opens a detail-drawer with side-by-side diff (current active vs
// proposed) and three actions:
//   - Akzeptieren   → POST /accept (snippet from proposal)
//   - Bearbeiten & Akzeptieren → opens a textarea, POST /accept with
//                                  { editedSnippet } in the body
//   - Verwerfen     → POST /reject (starts the 7-day cool-off)
// =============================================

function SkillLearningsInner() {
    usePageTitle('Skill-Learnings');

    const [versions, setVersions] = useState<SkillVersion[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [editedSnippet, setEditedSnippet] = useState<string>('');
    const [submitting, setSubmitting] = useState<'accept' | 'reject' | null>(null);
    const [error, setError] = useState<string | null>(null);

    const activeVersion = useMemo(
        () => versions.find(v => v.id === activeId) ?? null,
        [versions, activeId],
    );

    const fetchVersions = async () => {
        try {
            const res = await fetch('/api/swarm/skill-learnings');
            if (!res.ok) throw new Error('Liste konnte nicht geladen werden');
            const data = await res.json();
            setVersions(data.versions ?? []);
        } catch (e: any) {
            setError(e?.message ?? 'Unbekannter Fehler');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchVersions();
    }, []);

    const openDrawer = (id: string) => {
        const v = versions.find(x => x.id === id);
        if (!v) return;
        setActiveId(id);
        setEditing(false);
        setEditedSnippet(v.prompt_snippet);
        setError(null);
    };

    const closeDrawer = () => {
        setActiveId(null);
        setEditing(false);
        setEditedSnippet('');
        setError(null);
    };

    const handleAccept = async (withEdit: boolean) => {
        if (!activeVersion) return;
        setSubmitting('accept');
        setError(null);
        try {
            const body = withEdit ? JSON.stringify({ editedSnippet }) : undefined;
            const res = await fetch(`/api/swarm/skill-learnings/${activeVersion.id}/accept`, {
                method: 'POST',
                headers: body ? { 'Content-Type': 'application/json' } : undefined,
                body,
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data?.error ?? 'Akzeptieren fehlgeschlagen');
            }
            // Drop the version from the list and close the drawer
            setVersions(prev => prev.filter(v => v.id !== activeVersion.id));
            closeDrawer();
        } catch (e: any) {
            setError(e?.message ?? 'Unbekannter Fehler');
        } finally {
            setSubmitting(null);
        }
    };

    const handleReject = async () => {
        if (!activeVersion) return;
        if (!confirm(`Vorschlag für "${activeVersion.skill_name ?? 'Skill'}" wirklich verwerfen?`)) {
            return;
        }
        setSubmitting('reject');
        setError(null);
        try {
            const res = await fetch(`/api/swarm/skill-learnings/${activeVersion.id}/reject`, {
                method: 'POST',
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data?.error ?? 'Verwerfen fehlgeschlagen');
            }
            setVersions(prev => prev.filter(v => v.id !== activeVersion.id));
            closeDrawer();
        } catch (e: any) {
            setError(e?.message ?? 'Unbekannter Fehler');
        } finally {
            setSubmitting(null);
        }
    };

    return (
        <div className="min-h-[calc(100vh-3.5rem-2.5rem)] w-full bg-[#0B1120]">
            {/* Background glow */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/5 rounded-full blur-3xl" />
                <div className="absolute top-20 right-1/4 w-96 h-96 bg-cyan-600/5 rounded-full blur-3xl" />
            </div>

            <div className="relative z-10 p-6">
                <div className="mb-6">
                    <h1 className="text-2xl font-bold bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                        Skill-Learnings
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Vorschläge der KI für neue Versionen deiner Skills, basierend auf den letzten Run-Signalen
                    </p>
                </div>

                {loading ? (
                    <div className="flex items-center justify-center py-32">
                        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
                    </div>
                ) : versions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-32 text-center">
                        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-600/20 to-cyan-600/20 border border-white/5 flex items-center justify-center mb-6">
                            <Sparkles className="w-10 h-10 text-cyan-500" />
                        </div>
                        <h2 className="text-xl font-semibold text-slate-200 mb-2">
                            Keine offenen Vorschläge
                        </h2>
                        <p className="text-slate-500 max-w-md">
                            Skills lernen aus Run-Feedback — sobald genug Signale (Reviewer-Notes, Worker-Outputs, Korrekturen) vorhanden sind, erscheinen hier neue Vorschläge zur Akzeptanz.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {versions.map(v => (
                            <SkillLearningCard
                                key={v.id}
                                version={v}
                                onClick={() => openDrawer(v.id)}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* Detail drawer */}
            {activeVersion && (
                <div
                    className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex justify-end"
                    onClick={closeDrawer}
                >
                    <div
                        className="w-full max-w-3xl h-full bg-[#0B1120] border-l border-[#2d3136] overflow-y-auto"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="sticky top-0 z-10 bg-[#0B1120]/95 backdrop-blur border-b border-[#2d3136] px-6 py-4 flex items-center justify-between">
                            <div className="min-w-0">
                                <h2 className="text-lg font-semibold text-slate-100 truncate">
                                    {activeVersion.skill_name ?? 'Skill'}
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Vorschlag — Version {activeVersion.version_number}
                                </p>
                            </div>
                            <button
                                onClick={closeDrawer}
                                className="p-2 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
                                title="Schließen"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-5">
                            {activeVersion.diff_explanation && (
                                <section>
                                    <h3 className="text-xs uppercase tracking-wider text-slate-500 mb-2">
                                        Begründung
                                    </h3>
                                    <p className="text-sm text-slate-300 whitespace-pre-wrap">
                                        {activeVersion.diff_explanation}
                                    </p>
                                </section>
                            )}

                            {activeVersion.signal_summary && (
                                <section>
                                    <h3 className="text-xs uppercase tracking-wider text-slate-500 mb-2">
                                        Signale
                                    </h3>
                                    <p className="text-sm text-slate-300 whitespace-pre-wrap">
                                        {activeVersion.signal_summary}
                                    </p>
                                </section>
                            )}

                            <section>
                                <h3 className="text-xs uppercase tracking-wider text-slate-500 mb-2">
                                    Diff (alt → neu)
                                </h3>
                                <SkillLearningDiff
                                    oldSnippet={activeVersion.current_active_snippet ?? ''}
                                    newSnippet={activeVersion.prompt_snippet}
                                />
                            </section>

                            {editing && (
                                <section>
                                    <h3 className="text-xs uppercase tracking-wider text-slate-500 mb-2">
                                        Vorschlag bearbeiten
                                    </h3>
                                    <textarea
                                        value={editedSnippet}
                                        onChange={(e) => setEditedSnippet(e.target.value)}
                                        rows={12}
                                        className="w-full bg-[#1a1d21] border border-[#2d3136] rounded-lg p-3 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500/50"
                                    />
                                </section>
                            )}

                            {error && (
                                <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 text-sm text-red-300">
                                    {error}
                                </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2 pt-2">
                                {!editing && (
                                    <>
                                        <button
                                            onClick={() => handleAccept(false)}
                                            disabled={submitting !== null}
                                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-sm font-medium transition-all disabled:opacity-50"
                                        >
                                            {submitting === 'accept' ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <Check className="w-4 h-4" />
                                            )}
                                            Akzeptieren
                                        </button>
                                        <button
                                            onClick={() => setEditing(true)}
                                            disabled={submitting !== null}
                                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-sm font-medium transition-all disabled:opacity-50"
                                        >
                                            <Pencil className="w-4 h-4" />
                                            Bearbeiten & Akzeptieren
                                        </button>
                                        <button
                                            onClick={handleReject}
                                            disabled={submitting !== null}
                                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-sm font-medium transition-all disabled:opacity-50"
                                        >
                                            {submitting === 'reject' ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <X className="w-4 h-4" />
                                            )}
                                            Verwerfen
                                        </button>
                                    </>
                                )}
                                {editing && (
                                    <>
                                        <button
                                            onClick={() => handleAccept(true)}
                                            disabled={submitting !== null}
                                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-sm font-medium transition-all disabled:opacity-50"
                                        >
                                            {submitting === 'accept' ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                                <Check className="w-4 h-4" />
                                            )}
                                            Mit Bearbeitung akzeptieren
                                        </button>
                                        <button
                                            onClick={() => {
                                                setEditing(false);
                                                setEditedSnippet(activeVersion.prompt_snippet);
                                            }}
                                            disabled={submitting !== null}
                                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800/50 hover:bg-slate-700/50 text-slate-300 border border-white/5 text-sm font-medium transition-all disabled:opacity-50"
                                        >
                                            Abbrechen
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default function SkillLearningsPage() {
    return (
        <TileGuard tileKey="swarm">
            <SkillLearningsInner />
        </TileGuard>
    );
}
