"use client";

import { useEffect, useState, useCallback } from "react";
import type { ProjectStatusSnapshot, TrafficLight } from "../types";
import { isoWeek } from "../lib/weeks";

const DOT_BG: Record<TrafficLight, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-400",
  red: "bg-red-500",
};

function formatDate(iso: string): string {
  return new Date(iso).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function AmpelRow({ label, status, note }: { label: string; status: TrafficLight; note: string | null }) {
  return (
    <div className="flex items-start gap-3 py-1.5 border-b border-[#2d3136] last:border-0">
      <span className={`mt-1.5 w-3 h-3 rounded-full ${DOT_BG[status]} shrink-0`} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-white/90">{label}</div>
        {note && <div className="text-sm text-white/60 mt-0.5 break-words">{note}</div>}
      </div>
    </div>
  );
}

function PptStatus({
  snap,
  canRetry,
  onRetry,
  retrying,
}: {
  snap: ProjectStatusSnapshot;
  canRetry: boolean;
  onRetry: () => void;
  retrying: boolean;
}) {
  if (snap.ppt_blob_status === "stored" && snap.ppt_download_url) {
    return (
      <a
        href={snap.ppt_download_url}
        target="_blank"
        rel="noreferrer"
        className="inline-block text-sm text-blue-400 hover:text-blue-300 underline"
      >
        PPT herunterladen
      </a>
    );
  }
  if (snap.ppt_blob_status === "pending") {
    return <span className="text-sm text-white/60 italic">PPT wird erstellt…</span>;
  }
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-red-400">PPT-Erstellung fehlgeschlagen</span>
      {canRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="px-2 py-0.5 text-xs border border-[#2d3136] text-white/80 hover:bg-white/5 rounded disabled:opacity-50"
        >
          {retrying ? "Retry…" : "Retry"}
        </button>
      )}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  projectId: string;
  reportDate: string | null;
  canEdit: boolean;
}

export function StatusSnapshotDrawer({ open, onClose, projectId, reportDate, canEdit }: Props) {
  const [snapshots, setSnapshots] = useState<ProjectStatusSnapshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!reportDate) return;
    setError(null);
    setSnapshots(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${projectId}/snapshots`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      const all = (j.snapshots ?? []) as ProjectStatusSnapshot[];
      const forKw = all.filter((s) => s.report_date === reportDate);
      // for each one, fetch detail to get SAS url
      const detailed = await Promise.all(
        forKw.map(async (s) => {
          const r = await fetch(`/api/projektplaner/projekte/${projectId}/snapshots/${s.id}`);
          if (!r.ok) return s;
          const dj = await r.json();
          return (dj.snapshot ?? s) as ProjectStatusSnapshot;
        }),
      );
      setSnapshots(detailed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Laden fehlgeschlagen");
    }
  }, [projectId, reportDate]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function retry(snapshotId: number) {
    setRetryingId(snapshotId);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${projectId}/snapshots/${snapshotId}/render-ppt`,
        { method: "POST" },
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error ?? `Retry fehlgeschlagen (HTTP ${res.status})`);
      } else {
        await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry fehlgeschlagen");
    } finally {
      setRetryingId(null);
    }
  }

  if (!open || !reportDate) return null;

  const kwLabel = `KW ${String(isoWeek(reportDate)).padStart(2, "0")} (${reportDate.slice(0, 4)})`;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="w-full max-w-xl bg-[#0B1120] border-l border-[#2d3136] shadow-2xl flex flex-col">
        <header className="flex items-center justify-between px-5 py-3 border-b border-[#2d3136]">
          <div>
            <div className="text-base font-semibold text-white">{kwLabel} · {reportDate}</div>
            {snapshots && (
              <div className="text-xs text-white/50">{snapshots.length} Snapshot(s)</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/60 hover:text-white text-xl leading-none px-2"
            aria-label="Schließen"
          >
            ×
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </div>
          )}
          {!snapshots && !error && <div className="text-white/50 text-sm">Lädt…</div>}
          {snapshots?.map((s) => (
            <div key={s.id} className="rounded border border-[#2d3136] bg-[#1a1d21] p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-white">
                    {formatDate(s.created_at)}
                  </div>
                  <div className="text-xs text-white/60">
                    durch {s.created_by_display_name ?? `user ${s.created_by}`} · Snapshot #{s.id}
                  </div>
                </div>
                <PptStatus snap={s} canRetry={canEdit} onRetry={() => retry(s.id)} retrying={retryingId === s.id} />
              </div>

              <div className="border-t border-[#2d3136] pt-2">
                <AmpelRow label="Overall" status={s.overall_status} note={s.overall_note} />
                <AmpelRow label="Schedule" status={s.schedule_status} note={s.schedule_note} />
                <AmpelRow label="Budget" status={s.budget_status} note={s.budget_note} />
                <AmpelRow label="Scope" status={s.scope_status} note={s.scope_note} />
                <AmpelRow label="Resources" status={s.resources_status} note={s.resources_note} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#2d3136]">
                <div>
                  <div className="text-xs font-semibold text-white/70 mb-1">Completed this week</div>
                  {s.completed_bullets.length === 0
                    ? <div className="text-xs text-white/40">Keine Einträge</div>
                    : <ul className="text-sm text-white/80 list-disc pl-5 space-y-0.5">
                        {s.completed_bullets.map((b, i) => <li key={i}>{b}</li>)}
                      </ul>}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white/70 mb-1">Upcoming next week</div>
                  {s.upcoming_bullets.length === 0
                    ? <div className="text-xs text-white/40">Keine Einträge</div>
                    : <ul className="text-sm text-white/80 list-disc pl-5 space-y-0.5">
                        {s.upcoming_bullets.map((b, i) => <li key={i}>{b}</li>)}
                      </ul>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
