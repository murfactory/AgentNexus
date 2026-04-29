'use client';

import React from 'react';
import { X, Sparkles } from 'lucide-react';
import { TeamLibrary } from './team-library/team-library';
import type { InputValues } from '@/features/swarm/lib/types-v2';

interface TemplatePickerModalProps {
    open: boolean;
    onClose: () => void;
    /**
     * Callback when the user picks a template card.
     * `id` is the SwarmTeamTemplates UUID; `null` no longer occurs from
     * the TeamLibrary path (kept permissive for backwards-compat).
     * `inputValues` is the canonical payload from the drawer's <InputForm>
     * (or, for schema-less templates, `{ mission_text: '<typed text>' }`).
     */
    onPickPreset: (id: string | null, inputValues: InputValues) => void;
    onStartBlank: () => void;
}

/**
 * Modal shown when the user clicks "Neuer Swarm".
 *
 * M2a: Renders the DB-driven <TeamLibrary> (system + custom templates from
 *      /api/swarm/templates). Direct-launch happens in the parent — picking
 *      a card POSTs /api/swarm/v2 with the template_id and routes to the
 *      dashboard. The "Blank Canvas" button (footer) and "Eigenes Flowchart"
 *      (top-right inside TeamLibrary) both fall back to the flow-editor.
 */
export function TemplatePickerModal({
    open,
    onClose,
    onPickPreset,
    onStartBlank,
}: TemplatePickerModalProps) {
    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
        >
            <div
                className="relative w-full max-w-5xl max-h-[85vh] overflow-hidden
                    bg-[#0B1120] border border-white/10 rounded-2xl shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-white/5">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-purple-600/20 to-cyan-600/20 border border-white/10 flex items-center justify-center">
                            <Sparkles className="w-4 h-4 text-cyan-400" />
                        </div>
                        <div>
                            <h2 className="text-base font-semibold text-slate-100">Swarm starten</h2>
                            <p className="text-xs text-slate-500">
                                Wähle ein Team-Template — der Lead-Coordinator übernimmt die Aufgabenplanung.
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body — DB-driven TeamLibrary brings its own grid + tabs */}
                <div className="overflow-y-auto max-h-[calc(85vh-64px-72px)] p-6">
                    <TeamLibrary
                        onPickTemplate={(templateId, inputValues) =>
                            onPickPreset(templateId, inputValues)
                        }
                        onStartBlank={onStartBlank}
                    />
                </div>

                {/* Footer: blank option */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-white/5 bg-[#0d1422]">
                    <p className="text-xs text-slate-500">
                        Eigene Konfiguration? Öffne den Flow-Editor für manuelle Agent-Planung.
                    </p>
                    <button
                        onClick={onStartBlank}
                        className="px-4 py-2 rounded-lg text-xs font-medium
                            text-slate-300 hover:text-white
                            bg-[#1a1d21] border border-[#2d3136] hover:border-white/20
                            transition-colors"
                    >
                        Flow-Editor öffnen
                    </button>
                </div>
            </div>
        </div>
    );
}
