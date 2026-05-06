'use client';

import React from 'react';
import { Sparkles, ChevronRight } from 'lucide-react';
import type { SkillVersion } from '@/features/swarm/lib/types-v3';

// =============================================
// SkillLearningCard (M4-1)
// =============================================
// Compact card rendered in the /swarm/skill-learnings inbox grid.
// Shows: skill name, proposed version number, confidence badge, and a
// trimmed signal-summary so the user can scan many proposals quickly.
// Click → parent opens a detail-drawer with the full diff view.
// =============================================

interface SkillLearningCardProps {
    version: SkillVersion;
    onClick: () => void;
}

function confidenceBadgeClass(confidence: number | null): string {
    // Color-grading: <0.6 amber, <0.8 cyan, ≥0.8 emerald.
    if (confidence === null || confidence === undefined) {
        return 'bg-slate-500/10 text-slate-400 border-slate-500/30';
    }
    if (confidence >= 0.8) return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30';
    if (confidence >= 0.6) return 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30';
    return 'bg-amber-500/10 text-amber-300 border-amber-500/30';
}

function formatConfidence(confidence: number | null): string {
    if (confidence === null || confidence === undefined) return '–';
    return `${Math.round(confidence * 100)}%`;
}

function formatRelativeTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffMs = Date.now() - d.getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'gerade eben';
    if (mins < 60) return `vor ${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `vor ${hours}h`;
    const days = Math.floor(hours / 24);
    return `vor ${days}d`;
}

export function SkillLearningCard({ version, onClick }: SkillLearningCardProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="group text-left w-full bg-[#1a1d21] border border-[#2d3136] rounded-xl p-5
                hover:border-cyan-500/30 hover:bg-[#1e2127]
                transition-all duration-200"
        >
            <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-purple-600/20 to-cyan-600/20 border border-white/5 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                        <h3 className="text-sm font-semibold text-slate-100 truncate">
                            {version.skill_name ?? 'Skill'}
                        </h3>
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 group-hover:text-cyan-400 transition-colors" />
                    </div>
                    <div className="flex items-center gap-2 mb-3 flex-wrap">
                        <span className="text-[10px] uppercase tracking-wider text-slate-500">
                            Version {version.version_number}
                        </span>
                        <span
                            className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${confidenceBadgeClass(
                                version.confidence,
                            )}`}
                        >
                            Konfidenz {formatConfidence(version.confidence)}
                        </span>
                        <span className="text-[10px] text-slate-600">
                            {formatRelativeTime(version.created_at)}
                        </span>
                    </div>
                    {version.signal_summary && (
                        <p className="text-xs text-slate-400 line-clamp-3">
                            {version.signal_summary}
                        </p>
                    )}
                </div>
            </div>
        </button>
    );
}
