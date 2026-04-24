"use client";

import { Diamond, Plus } from "lucide-react";
import type { MilestoneType } from "../types";
import { MILESTONE_TYPES } from "../types";
import { currentMonday } from "../lib/weeks";

export const MILESTONE_TYPE_LABELS: Record<MilestoneType, string> = {
  "code-freeze": "Code Freeze",
  "mock-go-live": "Mock Go-Live",
  "go-live": "Go-Live",
  workshop: "Workshop",
  cutover: "Cut-over",
  custom: "Custom",
};

export const MILESTONE_TYPE_COLORS: Record<MilestoneType, string> = {
  "code-freeze": "#EF4444",
  "mock-go-live": "#F59E0B",
  "go-live": "#10B981",
  workshop: "#8B5CF6",
  cutover: "#3B82F6",
  custom: "#6B7280",
};

export const MILESTONE_DRAG_MIME = "application/x-milestone-type";

export function MilestoneChips({
  editable,
  onQuickAdd,
}: {
  editable: boolean;
  onQuickAdd: (type: MilestoneType, date: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 p-2 border-r border-[#2d3136] bg-[#15181c]">
      <div className="text-[10px] uppercase tracking-wide text-white/40 pb-1 px-1">
        Meilensteine
      </div>
      {MILESTONE_TYPES.map((t) => (
        <div
          key={t}
          draggable={editable}
          onDragStart={(e) => {
            if (!editable) return;
            e.dataTransfer.setData(MILESTONE_DRAG_MIME, t);
            e.dataTransfer.setData("text/plain", t);
            e.dataTransfer.effectAllowed = "copy";
          }}
          className={`group flex items-center gap-2 rounded border border-[#2d3136] bg-[#1a1d21] px-2 py-1.5 text-sm text-white/80 ${editable ? "cursor-grab active:cursor-grabbing hover:border-white/30" : "opacity-60"}`}
          title={editable ? `${MILESTONE_TYPE_LABELS[t]} — ziehen oder klicken` : MILESTONE_TYPE_LABELS[t]}
        >
          <Diamond
            size={12}
            fill={MILESTONE_TYPE_COLORS[t]}
            color={MILESTONE_TYPE_COLORS[t]}
            className="shrink-0"
          />
          <span className="flex-1 truncate whitespace-nowrap">
            {MILESTONE_TYPE_LABELS[t]}
          </span>
          {editable && (
            <button
              type="button"
              onClick={() => onQuickAdd(t, currentMonday())}
              className="ml-auto text-white/40 hover:text-white opacity-0 group-hover:opacity-100 transition"
              aria-label={`${MILESTONE_TYPE_LABELS[t]} hinzufügen`}
              title="Diese Woche hinzufügen"
            >
              <Plus size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
