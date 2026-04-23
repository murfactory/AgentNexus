"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { MilestoneType, ProjectMilestone } from "../types";
import { MILESTONE_TYPES } from "../types";
import { MILESTONE_TYPE_LABELS } from "./milestone-chips";

export function MilestonePopover({
  existing,
  initialType,
  initialDate,
  onSave,
  onDelete,
  onClose,
}: {
  existing?: ProjectMilestone;
  initialType?: MilestoneType;
  initialDate?: string;
  onSave: (data: { name: string; due_date: string; type: MilestoneType; note: string | null }) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [dueDate, setDueDate] = useState(
    existing?.due_date ?? initialDate ?? new Date().toISOString().slice(0, 10),
  );
  const [type, setType] = useState<MilestoneType>(
    existing?.type ?? initialType ?? "custom",
  );
  const [note, setNote] = useState(existing?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Name ist erforderlich");
      return;
    }
    if (!dueDate) {
      setError("Datum ist erforderlich");
      return;
    }
    onSave({
      name: name.trim(),
      due_date: dueDate,
      type,
      note: note.trim() ? note.trim() : null,
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={onClose}
    >
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[#1a1d21] border border-[#2d3136] text-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#2d3136] px-5 py-3">
          <h2 className="text-base font-semibold">
            {existing ? "Meilenstein bearbeiten" : "Neuer Meilenstein"}
          </h2>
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
          {error && (
            <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
              required
              autoFocus
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500"
              placeholder="z.B. Go-Live Phase 1"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Datum *</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Typ</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as MilestoneType)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
              >
                {MILESTONE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MILESTONE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wide text-white/50 mb-1">Notiz</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500 resize-none"
              placeholder="Optional"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#2d3136] px-5 py-3">
          <div>
            {existing && onDelete && (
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
              type="submit"
              className="px-4 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded font-medium"
            >
              Speichern
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
