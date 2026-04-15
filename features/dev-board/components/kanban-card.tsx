"use client";

import { useState } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Brain, Play, Trash2, Loader2, ExternalLink, Zap } from "lucide-react";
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
    onClick: () => void;
    onAnalyze: () => void;
    onAutomate: () => void;
    onDelete: () => void;
    onDragStart: () => void;
    onDragEnd: () => void;
    showAnalyzeButton: boolean;
    showAutomateButton: boolean;
}

export function KanbanCard({
    card,
    onClick,
    onAnalyze,
    onAutomate,
    onDelete,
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

    const handleDelete = (e: React.MouseEvent) => {
        e.stopPropagation();
        onDelete();
    };

    return (
        <div
            draggable
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(); }}
            onDragEnd={onDragEnd}
            onClick={onClick}
            className="group p-3 rounded-lg bg-slate-900/60 border border-white/5 hover:border-white/15 hover:bg-slate-900/80 cursor-pointer transition-all"
        >
            {/* Header: Type + Priority + WI ID + Auto-Dev */}
            <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${typeColor}`}>
                        {card.work_item_type || "Item"}
                    </span>
                    <span className={`text-[10px] font-mono ${priority.color}`}>
                        #{card.work_item_id}
                    </span>
                    {card.auto_development && (
                        <span className="text-[10px] px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" title="Auto-Development aktiviert">
                            <Zap className="h-2.5 w-2.5 inline" />
                        </span>
                    )}
                </div>
                <button
                    onClick={handleDelete}
                    className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-all"
                >
                    <Trash2 className="h-3 w-3" />
                </button>
            </div>

            {/* Title */}
            <p className="text-sm text-slate-200 font-medium leading-snug mb-2 line-clamp-2">
                {card.title || "Untitled"}
            </p>

            {/* Project + Iteration + DevOps State */}
            <div className="flex items-center gap-2 mb-2 text-[10px] text-slate-500">
                <span className="truncate max-w-[100px]">{card.devops_project}</span>
                {card.devops_state && (
                    <>
                        <span>·</span>
                        <span className="truncate text-slate-400">{card.devops_state}</span>
                    </>
                )}
                {card.iteration_path && (
                    <>
                        <span>/</span>
                        <span className="truncate max-w-[100px]">
                            {card.iteration_path.split("\\").pop()}
                        </span>
                    </>
                )}
            </div>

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
