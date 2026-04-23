'use client';

import React from 'react';
import { X, Sparkles } from 'lucide-react';
import { FLOW_PRESETS, type FlowPresetId } from '@/features/swarm/lib/flow-presets';

interface TemplatePickerModalProps {
    open: boolean;
    onClose: () => void;
    onPickPreset: (id: FlowPresetId) => void;
    onStartBlank: () => void;
}

/**
 * Modal shown when the user clicks "Neuer Swarm" — offers the five
 * prebuilt templates as cards plus a "Blank canvas" fallback for
 * custom flows.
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
                            <h2 className="text-base font-semibold text-slate-100">Swarm-Template wählen</h2>
                            <p className="text-xs text-slate-500">
                                Ein vorkonfigurierter Flow — du musst nur noch die Mission eintippen und Launch drücken.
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

                {/* Grid */}
                <div className="overflow-y-auto max-h-[calc(85vh-64px-72px)] p-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {FLOW_PRESETS.map((preset) => (
                            <button
                                key={preset.id}
                                onClick={() => onPickPreset(preset.id)}
                                className="group text-left bg-[#151921] hover:bg-[#1a1d21]
                                    border border-[#2d3136] hover:border-white/20
                                    rounded-xl p-5 transition-all duration-200
                                    hover:scale-[1.01]
                                    relative overflow-hidden"
                                style={{
                                    boxShadow: `inset 0 1px 0 0 ${preset.accentHex}15`,
                                }}
                            >
                                {/* Accent bar */}
                                <div
                                    className="absolute top-0 left-0 right-0 h-1 opacity-60 group-hover:opacity-100 transition-opacity"
                                    style={{ background: preset.accentHex }}
                                />

                                <div className="flex items-start justify-between mb-3">
                                    <span className="text-3xl">{preset.icon}</span>
                                    <div className="flex gap-0.5 text-lg opacity-70">
                                        {preset.agentEmojis.map((emoji, i) => (
                                            <span key={i}>{emoji}</span>
                                        ))}
                                    </div>
                                </div>

                                <h3 className="text-sm font-semibold text-slate-100 mb-1">{preset.title}</h3>
                                <p
                                    className="text-[11px] font-mono mb-3 tracking-tight"
                                    style={{ color: preset.accentHex }}
                                >
                                    {preset.tagline}
                                </p>
                                <p className="text-xs text-slate-400 leading-relaxed mb-3">{preset.description}</p>

                                <div className="pt-3 border-t border-white/5">
                                    <p className="text-[10px] text-slate-600 uppercase tracking-wider mb-1">
                                        Gut für
                                    </p>
                                    <p className="text-[11px] text-slate-400">{preset.useCase}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Footer: blank option */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-white/5 bg-[#0d1422]">
                    <p className="text-xs text-slate-500">
                        Nichts passt? Starte mit leerem Canvas und konfiguriere selbst.
                    </p>
                    <button
                        onClick={onStartBlank}
                        className="px-4 py-2 rounded-lg text-xs font-medium
                            text-slate-300 hover:text-white
                            bg-[#1a1d21] border border-[#2d3136] hover:border-white/20
                            transition-colors"
                    >
                        Leeres Canvas öffnen
                    </button>
                </div>
            </div>
        </div>
    );
}
