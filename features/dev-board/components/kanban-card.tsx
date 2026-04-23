"use client";

import { useState } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Brain, Play, Loader2, ExternalLink, Zap } from "lucide-react";
import type { BoardCard } from "./kanban-board";

const TYPE_COLORS: Record<string, string> = {
    Development: "bg-cyan-500/20 text-cyan-300 border-cyan-500/30",
    Bug: "bg-red-500/20 text-red-300 border-red-500/30",
    Task: "bg-blue-500/20 text-blue-300 border-blue-500/30",
    "User Story": "bg-green-500/20 text-green-300 border-green-500/30",
    Feature: "bg-purple-500/20 text-purple-300 border-purple-500/30",
    Epic: "bg-orange-500/20 text-orange-300 border-orange-500/30",
    Issue: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
    Requirement: "bg-teal-500/20 text-teal-300 border-teal-500/30",
};

const PRIORITY_LABELS: Record<number, { label: string; color: string }> = {
    1: { label: "Kritisch", color: "text-red-400" },
    2: { label: "Hoch", color: "text-orange-400" },
    3: { label: "Mittel", color: "text-yellow-400" },
    4: { label: "Niedrig", color: "text-slate-400" },
};

interface KanbanCardProps {
    card: BoardCard;
    compact?: boolean;
    onClick: () => void;
    onAnalyze: () => void;
    onAutomate: () => void;
    onDragStart: () => void;
    onDragEnd: () => void;
    showAnalyzeButton: boolean;
    showAutomateButton: boolean;
}

export function KanbanCard({
    card,
    compact = false,
    onClick,
    onAnalyze,
    onAutomate,
    onDragStart,
    onDragEnd,
    showAnalyzeButton,
    showAutomateButton,
}: KanbanCardProps) {
    const [analyzing, setAnalyzing] = useState(false);
    const [automating, setAutomating] = useState(false);

    const typeColor = TYPE_COLORS[card.work_item_type || ""] || "bg-slate-500/20 text-slate-300 border-slate-500/30";
    const priority = PRIORITY_LABELS[card.priority] || PRIORITY_LABELS[3];
    const analysis = card.ai_analysis ? JSON.parse(card.ai_analysis) : null;

    const handleAnalyze = async (e: React.MouseEvent) => {
        e.stopPropagation();
        setAnalyzing(true);
        try { await onAnalyze(); } finally { setAnalyzing(false); }
    };

    const handleAutomate = async (e: React.MouseEvent) => {
        e.stopPropagation();
        setAutomating(true);
        try { await onAutomate(); } finally { setAutomating(false); }
    };

    if (compact) {
        return (
            <div
                draggable
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(); }}
                onDragEnd={onDragEnd}
                onClick={onClick}
                title={card.title || "Untitled"}
                className="group flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-slate-900/60 border border-white/5 hover:border-white/15 hover:bg-slate-900/80 cursor-pointer transition-all min-w-0"
            >
                <span className={`shrink-0 text-[10px] px-1 py-0.5 rounded border ${typeColor}`}>
                    {(card.work_item_type || "?").slice(0, 3)}
                </span>
                <span className={`shrink-0 text-[10px] font-mono ${priority.color}`}>
                    #{card.work_item_id}
                </span>
                <span className="flex-1 truncate text-xs text-slate-200">
                    {card.title || "Untitled"}
                </span>
                {analysis && (
                    <span
                        className={`shrink-0 text-[10px] font-mono ${
                            analysis.score >= 80 ? 'text-emerald-400' :
                            analysis.score >= 50 ? 'text-amber-400' : 'text-red-400'
                        }`}
                        title={`AI Score: ${analysis.score}`}
                    >
                        {analysis.score}
                    </span>
                )}
                {card.auto_development && (
                    <Zap className="shrink-0 h-3 w-3 text-emerald-400" aria-label="Auto-Development aktiviert" />
                )}
                {card.pr_url && (
                    <ExternalLink className="shrink-0 h-3 w-3 text-cyan-400" aria-label="Pull Request" />
                )}
                {card.automation_status === 'running' && (
                    <Loader2 className="shrink-0 h-3 w-3 animate-spin text-cyan-400" aria-label="Automation läuft" />
                )}
            </div>
        );
    }

    return (
        <div
            draggable
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(); }}
            onDragEnd={onDragEnd}
            onClick={onClick}
            className="group p-3 rounded-lg bg-slate-900/60 border border-white/5 hover:border-white/15 hover:bg-slate-900/80 cursor-pointer transition-all"
        >
            {/* Header: Type + Project + WI ID + Auto-Dev */}
            <div className="flex items-center gap-1.5 mb-2 min-w-0">
                <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded border ${typeColor}`}>
                    {card.work_item_type || "Item"}
                </span>
                <span className="truncate text-[10px] text-slate-400">
                    {card.devops_project}
                </span>
                <span className={`shrink-0 text-[10px] font-mono ${priority.color}`}>
                    #{card.work_item_id}
                </span>
                {card.auto_development && (
                    <span className="shrink-0 text-[10px] px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" title="Auto-Development aktiviert">
                        <Zap className="h-2.5 w-2.5 inline" />
                    </span>
                )}
            </div>

            {/* Title */}
            <p className="text-sm text-slate-200 font-medium leading-snug mb-2 line-clamp-2">
                {card.title || "Untitled"}
            </p>

            {/* AI Score */}
            {analysis && (
                <div className="mb-2">
                    <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                                className={`h-full rounded-full transition-all ${
                                    analysis.score >= 80 ? 'bg-emerald-500' :
                                    analysis.score >= 50 ? 'bg-amber-500' : 'bg-red-500'
                                }`}
                                style={{ width: `${analysis.score}%` }}
                            />
                        </div>
                        <span className={`text-[10px] font-mono ${
                            analysis.score >= 80 ? 'text-emerald-400' :
                            analysis.score >= 50 ? 'text-amber-400' : 'text-red-400'
                        }`}>
                            {analysis.score}
                        </span>
                    </div>
                </div>
            )}

            {/* PR Link */}
            {card.pr_url && (
                <a
                    href={card.pr_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300 mb-2"
                >
                    <ExternalLink className="h-3 w-3" />
                    Pull Request
                </a>
            )}

            {/* Automation Status */}
            {card.automation_status && (
                <div className="mb-2">
                    <Badge variant={card.automation_status === 'running' ? 'default' : card.automation_status === 'success' ? 'secondary' : 'outline'} className="text-[10px]">
                        {card.automation_status === 'running' && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                        {card.automation_status}
                    </Badge>
                </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-1.5 mt-1">
                {showAnalyzeButton && (
                    <button
                        onClick={handleAnalyze}
                        disabled={analyzing}
                        className="flex items-center gap-1 px-2 py-1 rounded text-[10px] bg-amber-500/10 border border-amber-500/20 text-amber-300 hover:bg-amber-500/20 transition-all disabled:opacity-50"
                    >
                        {analyzing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Brain className="h-3 w-3" />}
                        Analysieren
                    </button>
                )}
                {showAutomateButton && (
                    <button
                        onClick={handleAutomate}
                        disabled={automating}
                        className="flex items-center gap-1 px-2 py-1 rounded text-[10px] bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 hover:bg-cyan-500/20 transition-all disabled:opacity-50"
                    >
                        {automating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                        Automation
                    </button>
                )}
            </div>
        </div>
    );
}
