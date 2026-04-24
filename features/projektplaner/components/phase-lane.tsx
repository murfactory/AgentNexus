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
  // Live drag preview — updated on every mousemove WITHOUT a network call.
  // Only committed (PUT) on mouseup if it differs from the original phase.
  const [dragPreview, setDragPreview] = useState<{ start_week: string; end_week: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Timestamp of the last drag-end, used to suppress the synthetic click that
  // follows a drag on the parent bar.
  const lastDragEndRef = useRef<number>(0);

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
    // Snapshot current phase bounds so the move handler uses a stable baseline.
    const snapshot = { start_week: phase.start_week, end_week: phase.end_week };
    setDragPreview(snapshot);
    // Accumulate the latest preview locally; rAF coalesces rapid mouse events
    // so we re-render at screen refresh rate max, regardless of pointer speed.
    let pending: { start_week: string; end_week: string } | null = null;
    let rafId: number | null = null;
    function flush() {
      rafId = null;
      if (pending) setDragPreview(pending);
    }
    function move(ev: MouseEvent) {
      const w = weekFromClientX(ev.clientX);
      if (!w) return;
      if (side === "left") {
        if (w > snapshot.end_week) return;
        pending = { start_week: w, end_week: snapshot.end_week };
      } else {
        if (w < snapshot.start_week) return;
        pending = { start_week: snapshot.start_week, end_week: w };
      }
      if (rafId === null) rafId = requestAnimationFrame(flush);
    }
    function up() {
      lastDragEndRef.current = Date.now();
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      // Commit: one network call IF the final value differs from the snapshot.
      const final = pending ?? snapshot;
      setDragPreview(null);
      setDragSide(null);
      if (final.start_week !== snapshot.start_week || final.end_week !== snapshot.end_week) {
        onUpdate({ phase_key: phaseKey, start_week: final.start_week, end_week: final.end_week });
      }
    }
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  // During an active drag, render from the local preview; otherwise from the
  // authoritative phase prop. This keeps the bar responsive at 60 fps without
  // any network roundtrip until the user releases the mouse.
  const shownStart = dragPreview?.start_week ?? phase?.start_week ?? null;
  const shownEnd = dragPreview?.end_week ?? phase?.end_week ?? null;
  const start = shownStart ? weekDiff(rangeStart, shownStart) : 0;
  const end = shownEnd ? weekDiff(rangeStart, shownEnd) : 0;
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
          className={`absolute top-1.5 h-8 rounded flex items-center px-2 text-sm text-white shadow ${dragSide ? "cursor-ew-resize" : "cursor-pointer"}`}
          style={{
            left: `${leftPct}%`,
            width: `${widthPct}%`,
            backgroundColor: PHASE_COLORS[phaseKey],
            opacity: dragSide ? 0.85 : 1,
          }}
          onClick={(e) => {
            // Suppress synthetic click that fires after a drag-resize ends on
            // a child handle (click bubbles up from the bar after mouseup).
            if (dragSide || Date.now() - lastDragEndRef.current < 250) return;
            e.stopPropagation();
            onEditRequest();
          }}
          title={`${PHASE_LABELS[phaseKey]} (${shownStart} → ${shownEnd})`}
        >
          <span className="select-none truncate font-medium">{PHASE_LABELS[phaseKey]}</span>
          {editable && (
            <>
              {/* Left resize handle — wider hit-area (w-3 = 12px) with thin
                  visual indicator inside, so clicks don't bubble to the bar. */}
              <div
                onMouseDown={(e) => onMouseDown("left", e)}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                className="absolute left-0 top-0 bottom-0 w-3 cursor-ew-resize z-10 group/handle"
                aria-label="Phase am linken Rand verkleinern/vergrößern"
              >
                <div className="absolute left-0 top-0 bottom-0 w-1.5 rounded-l bg-white/0 group-hover/handle:bg-white/40" />
              </div>
              <div
                onMouseDown={(e) => onMouseDown("right", e)}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                className="absolute right-0 top-0 bottom-0 w-3 cursor-ew-resize z-10 group/handle"
                aria-label="Phase am rechten Rand verkleinern/vergrößern"
              >
                <div className="absolute right-0 top-0 bottom-0 w-1.5 rounded-r bg-white/0 group-hover/handle:bg-white/40" />
              </div>
            </>
          )}
        </div>
      ) : editable ? (
        <button
          className="ml-auto mr-4 text-sm text-white/40 hover:text-white z-10"
          onClick={onEditRequest}
        >
          + Phase planen
        </button>
      ) : null}
    </div>
  );
}
