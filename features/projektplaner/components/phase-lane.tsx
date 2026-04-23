"use client";

import { useRef, useState } from "react";
import type { PhaseKey, ProjectPhase } from "../types";
import { PHASE_COLORS, PHASE_LABELS } from "../types";
import { addWeeks, weekDiff, mondayOf } from "../lib/weeks";

export function PhaseLane({
  phaseKey,
  phase,
  rangeStart,
  zoomWeeks,
  editable,
  onEditRequest,
  onUpdate,
}: {
  phaseKey: PhaseKey;
  phase: ProjectPhase | null;
  rangeStart: string;
  zoomWeeks: number;
  editable: boolean;
  onEditRequest: () => void;
  onUpdate: (p: { phase_key: PhaseKey; start_week: string; end_week: string }) => void;
}) {
  const [dragSide, setDragSide] = useState<"left" | "right" | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  function weekFromClientX(clientX: number): string {
    if (!ref.current) return rangeStart;
    const rect = ref.current.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.round(rel * zoomWeeks);
    return mondayOf(addWeeks(rangeStart, idx));
  }

  function onMouseDown(side: "left" | "right", e: React.MouseEvent) {
    if (!editable || !phase) return;
    e.stopPropagation();
    e.preventDefault();
    setDragSide(side);
    function move(ev: MouseEvent) {
      if (!phase) return;
      const w = weekFromClientX(ev.clientX);
      if (side === "left") {
        if (w <= phase.end_week) {
          onUpdate({ phase_key: phaseKey, start_week: w, end_week: phase.end_week });
        }
      } else {
        if (w >= phase.start_week) {
          onUpdate({ phase_key: phaseKey, start_week: phase.start_week, end_week: w });
        }
      }
    }
    function up() {
      setDragSide(null);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    }
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  const start = phase ? weekDiff(rangeStart, phase.start_week) : 0;
  const end = phase ? weekDiff(rangeStart, phase.end_week) : 0;
  const clampedStart = Math.max(0, start);
  const clampedEnd = Math.min(zoomWeeks - 1, end);
  const leftPct = (clampedStart / zoomWeeks) * 100;
  const widthPct = phase && clampedEnd >= clampedStart
    ? ((clampedEnd - clampedStart + 1) / zoomWeeks) * 100
    : 0;

  return (
    <div
      ref={ref}
      className="h-11 relative border-b border-[#2d3136] flex items-center"
      data-phase-key={phaseKey}
    >
      <span className="absolute left-2 text-[11px] uppercase tracking-wide text-white/40 pointer-events-none z-0">
        {PHASE_LABELS[phaseKey]}
      </span>
      {phase ? (
        <div
          className={`absolute top-1.5 h-8 rounded flex items-center px-2 text-xs text-white shadow ${dragSide ? "cursor-ew-resize" : "cursor-pointer"}`}
          style={{
            left: `${leftPct}%`,
            width: `${widthPct}%`,
            backgroundColor: PHASE_COLORS[phaseKey],
            opacity: dragSide ? 0.85 : 1,
          }}
          onClick={(e) => {
            if (dragSide) return;
            e.stopPropagation();
            onEditRequest();
          }}
          title={`${PHASE_LABELS[phaseKey]} (${phase.start_week} → ${phase.end_week})`}
        >
          <span className="select-none truncate font-medium">{PHASE_LABELS[phaseKey]}</span>
          {editable && (
            <>
              <div
                onMouseDown={(e) => onMouseDown("left", e)}
                className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/30 rounded-l"
              />
              <div
                onMouseDown={(e) => onMouseDown("right", e)}
                className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/30 rounded-r"
              />
            </>
          )}
        </div>
      ) : editable ? (
        <button
          className="ml-auto mr-4 text-xs text-white/40 hover:text-white z-10"
          onClick={onEditRequest}
        >
          + Phase planen
        </button>
      ) : null}
    </div>
  );
}
