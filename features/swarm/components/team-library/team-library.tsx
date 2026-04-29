'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Plus, AlertCircle, RefreshCw } from 'lucide-react';
import type { FlowTemplate, InputValues } from '@/features/swarm/lib/types-v2';
import { TeamLibraryCard } from './team-library-card';
import { TeamLibraryDetailDrawer } from './team-library-detail-drawer';

export interface TeamLibraryProps {
    /** M2b-1: payload is now the full `inputValues` map. */
    onPickTemplate: (templateId: string, inputValues: InputValues) => void;
    onStartBlank: () => void; // "Eigenes Flowchart" button at top-right
}

type TabKey = 'system' | 'user';

/**
 * Card-grid container for the V3 Team-Templates Library.
 * - Loads /api/swarm/templates?scope=all once on mount.
 * - Splits client-side into System (user_id===null) and Eigene (user_id!==null).
 * - Click on card opens detail drawer; "Mit diesem Team starten" calls onPickTemplate.
 */
export function TeamLibrary({ onPickTemplate, onStartBlank }: TeamLibraryProps) {
    const [templates, setTemplates] = useState<FlowTemplate[] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<TabKey>('system');
    const [selected, setSelected] = useState<FlowTemplate | null>(null);
    const [reloadCounter, setReloadCounter] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);

        fetch('/api/swarm/templates?scope=all')
            .then(async (res) => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then((data) => {
                if (cancelled) return;
                setTemplates(data.templates ?? []);
            })
            .catch((err) => {
                if (cancelled) return;
                setError(err instanceof Error ? err.message : 'Fehler beim Laden');
            })
            .finally(() => {
                if (cancelled) return;
                setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [reloadCounter]);

    const { systemTemplates, userTemplates } = useMemo(() => {
        const list = templates ?? [];
        // System-owned: user_id is NULL or the literal 'system' (Migration 032 seed format)
        const isSystem = (t: FlowTemplate) => t.user_id === null || t.user_id === 'system';
        return {
            systemTemplates: list.filter(isSystem),
            userTemplates: list.filter((t) => !isSystem(t)),
        };
    }, [templates]);

    const visibleTemplates =
        activeTab === 'system' ? systemTemplates : userTemplates;

    const handleCardClick = (template: FlowTemplate) => {
        setSelected(template);
    };

    const handleUseTemplate = (templateId: string, inputValues: InputValues) => {
        setSelected(null);
        onPickTemplate(templateId, inputValues);
    };

    const handleRetry = () => {
        setReloadCounter((c) => c + 1);
    };

    return (
        <div className="flex flex-col gap-5">
            {/* Header row: tabs + blank button */}
            <div className="flex items-center justify-between gap-4">
                {/* Tab switcher */}
                <div className="flex items-center gap-6">
                    {(['system', 'user'] as const).map((tab) => {
                        const isActive = tab === activeTab;
                        const label = tab === 'system' ? 'System' : 'Eigene';
                        return (
                            <button
                                key={tab}
                                type="button"
                                onClick={() => setActiveTab(tab)}
                                className={`relative pb-2 text-sm transition-colors ${
                                    isActive
                                        ? 'text-cyan-400 font-bold'
                                        : 'text-slate-400 font-medium hover:text-slate-200'
                                }`}
                            >
                                {label}
                                {isActive && (
                                    <span className="absolute left-0 right-0 -bottom-px h-0.5 bg-cyan-400 rounded-full" />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Blank canvas escape hatch */}
                <button
                    type="button"
                    onClick={onStartBlank}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
                        text-slate-300 hover:text-white
                        bg-[#1a1d21] border border-[#2d3136] hover:border-white/20
                        transition-colors"
                >
                    <Plus className="w-3.5 h-3.5" />
                    Eigenes Flowchart
                </button>
            </div>

            {/* Body */}
            {loading && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[0, 1, 2].map((i) => (
                        <div
                            key={i}
                            className="bg-[#151921] border border-[#2d3136] rounded-xl p-5 h-40 animate-pulse"
                        />
                    ))}
                </div>
            )}

            {!loading && error && (
                <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span className="truncate">Fehler beim Laden der Templates: {error}</span>
                    </div>
                    <button
                        type="button"
                        onClick={handleRetry}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium text-red-200 hover:text-white bg-red-500/20 hover:bg-red-500/30 transition-colors shrink-0"
                    >
                        <RefreshCw className="w-3 h-3" />
                        Erneut versuchen
                    </button>
                </div>
            )}

            {!loading && !error && visibleTemplates.length === 0 && (
                <div className="px-6 py-10 rounded-xl bg-[#151921] border border-[#2d3136] text-center">
                    <p className="text-sm text-slate-400">
                        {activeTab === 'user'
                            ? "Du hast noch keine eigenen Teams. Klick auf ein System-Template und 'Anpassen' (kommt in M2b)."
                            : 'Aktuell sind keine System-Templates verfügbar.'}
                    </p>
                </div>
            )}

            {!loading && !error && visibleTemplates.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {visibleTemplates.map((template) => (
                        <TeamLibraryCard
                            key={template.id}
                            template={template}
                            onClick={handleCardClick}
                        />
                    ))}
                </div>
            )}

            {/* Detail drawer */}
            <TeamLibraryDetailDrawer
                template={selected}
                onClose={() => setSelected(null)}
                onUseTemplate={handleUseTemplate}
            />
        </div>
    );
}
