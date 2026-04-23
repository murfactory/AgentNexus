"use client";

import { KanbanCard } from "./kanban-card";
import type { BoardCard } from "./kanban-board";

const COLOR_MAP: Record<string, { bg: string; border: string; text: string; count: string }> = {
    slate: { bg: "bg-slate-900/40", border: "border-slate-700/40", text: "text-slate-300", count: "bg-slate-700 text-slate-300" },
    amber: { bg: "bg-amber-900/10", border: "border-amber-700/30", text: "text-amber-300", count: "bg-amber-700/50 text-amber-200" },
    orange: { bg: "bg-orange-900/10", border: "border-orange-700/30", text: "text-orange-300", count: "bg-orange-700/50 text-orange-200" },
    emerald: { bg: "bg-emerald-900/10", border: "border-emerald-700/30", text: "text-emerald-300", count: "bg-emerald-700/50 text-emerald-200" },
    cyan: { bg: "bg-cyan-900/10", border: "border-cyan-700/30", text: "text-cyan-300", count: "bg-cyan-700/50 text-cyan-200" },
    indigo: { bg: "bg-indigo-900/10", border: "border-indigo-700/30", text: "text-indigo-300", count: "bg-indigo-700/50 text-indigo-200" },
    purple: { bg: "bg-purple-900/10", border: "border-purple-700/30", text: "text-purple-300", count: "bg-purple-700/50 text-purple-200" },
    rose: { bg: "bg-rose-900/10", border: "border-rose-700/30", text: "text-rose-300", count: "bg-rose-700/50 text-rose-200" },
    pink: { bg: "bg-pink-900/10", border: "border-pink-700/30", text: "text-pink-300", count: "bg-pink-700/50 text-pink-200" },
    green: { bg: "bg-green-900/10", border: "border-green-700/30", text: "text-green-300", count: "bg-green-700/50 text-green-200" },
    red: { bg: "bg-red-900/15", border: "border-red-700/40", text: "text-red-300", count: "bg-red-700/60 text-red-200" },
};

interface KanbanLaneProps {
    id: string;
    title: string;
    color: string;
    description: string;
    stepLabel?: string;
    cards: BoardCard[];
    orientation?: "horizontal" | "vertical";
    compact?: boolean;
    onCardClick: (card: BoardCard) => void;
    onAnalyze: (cardId: string) => void;
    onAutomate: (cardId: string) => void;
    onDragStart: (cardId: string) => void;
    onDragEnd: () => void;
    onDrop: (laneId: string) => void;
    isDragTarget: boolean;
}

export function KanbanLane({
    id,
    title,
    color,
    description,
    stepLabel,
    cards,
    orientation = "horizontal",
    compact = false,
    onCardClick,
    onAnalyze,
    onAutomate,
    onDragStart,
    onDragEnd,
    onDrop,
    isDragTarget,
}: KanbanLaneProps) {
    const colors = COLOR_MAP[color] || COLOR_MAP.slate;
    const isVertical = orientation === "vertical";

    return (
        <div
            className={`min-w-0 min-h-0 rounded-xl ${colors.bg} border ${colors.border} flex flex-col transition-all ${isDragTarget ? 'ring-2 ring-cyan-500/30' : ''}`}
            onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('ring-2', 'ring-cyan-400/50'); }}
            onDragLeave={(e) => { e.currentTarget.classList.remove('ring-2', 'ring-cyan-400/50'); }}
            onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('ring-2', 'ring-cyan-400/50'); onDrop(id); }}
        >
            {/* Lane Header */}
            <div className="px-3 py-3 border-b border-white/5 shrink-0">
                <div className="flex items-center justify-between mb-1">
                    <h3 className={`text-sm font-semibold ${colors.text}`}>
                        {stepLabel && (
                            <span className="mr-1.5 font-mono text-xs font-normal text-slate-500">
                                {stepLabel}
                            </span>
                        )}
                        {title}
                    </h3>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${colors.count}`}>
                        {cards.length}
                    </span>
                </div>
                <p className="text-xs text-slate-500">{description}</p>
            </div>

            {/* Cards — overflow-y-auto is a fallback when more cards fit than the
                 row height allows; in normal cases the lane height is driven by the
                 grid row, so the scrollbar only appears when truly needed. */}
            <div
                className={
                    isVertical
                        ? "p-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2"
                        : "flex-1 min-h-0 overflow-y-auto p-2 space-y-2"
                }
            >
                {cards.length === 0 && (
                    <div className={`text-center text-slate-600 text-xs ${isVertical ? 'py-4 col-span-full' : 'py-8'}`}>
                        Keine Karten
                    </div>
                )}
                {cards.map(card => (
                    <KanbanCard
                        key={card.id}
                        card={card}
                        compact={compact}
                        onClick={() => onCardClick(card)}
                        onAnalyze={() => onAnalyze(card.id)}
                        onAutomate={() => onAutomate(card.id)}
                        onDragStart={() => onDragStart(card.id)}
                        onDragEnd={onDragEnd}
                        showAnalyzeButton={card.lane === 'design' || card.lane === 'analysis'}
                        showAutomateButton={card.lane === 'coding'}
                    />
                ))}
            </div>
        </div>
    );
}
