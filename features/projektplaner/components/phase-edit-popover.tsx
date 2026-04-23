"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { PhaseKey, ProjectPhase } from "../types";
import { PHASE_LABELS } from "../types";
import { addWeeks, currentMonday, isoWeek } from "../lib/weeks";

function formatWeekOption(monday: string): string {
  const year = monday.slice(0, 4);
  const kw = isoWeek(monday);
  return `KW ${String(kw).padStart(2, "0")} (${year}) — ${monday}`;
}

export function PhaseEditPopover({
  phaseKey,
  currentPhase,
  onSave,
  onDelete,
  onClose,
}: {
  phaseKey: PhaseKey;
  currentPhase: ProjectPhase | null;
  onSave: (p: { phase_key: PhaseKey; start_week: string; end_week: string }) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const options = useMemo(() => {
    const opts: string[] = [];
    const base = addWeeks(currentMonday(), -12);
    for (let i = 0; i < 64; i++) opts.push(addWeeks(base, i));
    return opts;
  }, []);

  const [startWeek, setStartWeek] = useState(currentPhase?.start_week ?? options[12]);
  const [endWeek, setEndWeek] = useState(
    currentPhase?.end_week ?? options[Math.min(options.length - 1, 16)],
  );

  const endOptions = options.filter((o) => o >= startWeek);
  const effectiveEnd = endWeek < startWeek ? startWeek : endWeek;

  function handleSave() {
    if (!startWeek || !effectiveEnd) return;
    if (effectiveEnd < startWeek) return;
    onSave({ phase_key: phaseKey, start_week: startWeek, end_week: effectiveEnd });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg bg-[#1a1d21] border border-[#2d3136] text-white shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2d3136] px-5 py-3">
          <h2 className="text-base font-semibold">Phase: {PHASE_LABELS[phaseKey]}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-white/60 hover:text-white"
            aria-label="Schließen"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              Start-KW
            </label>
            <select
              value={startWeek}
              onChange={(e) => {
                const v = e.target.value;
                setStartWeek(v);
                if (endWeek < v) setEndWeek(v);
              }}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            >
              {options.map((o) => (
                <option key={o} value={o}>
                  {formatWeekOption(o)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">
              End-KW
            </label>
            <select
              value={effectiveEnd}
              onChange={(e) => setEndWeek(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
            >
              {endOptions.map((o) => (
                <option key={o} value={o}>
                  {formatWeekOption(o)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#2d3136] px-5 py-3">
          <div>
            {currentPhase && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete();
                  onClose();
                }}
                className="px-3 py-1.5 text-sm text-red-300 hover:text-red-200 hover:bg-red-500/10 rounded"
              >
                Löschen
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm text-white/70 hover:text-white rounded"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded font-medium"
            >
              Speichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
