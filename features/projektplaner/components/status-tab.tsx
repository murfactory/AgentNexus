"use client";

import { useCallback, useEffect, useState } from "react";
import type { Project, ProjectWeeklyStatus, TrafficLight } from "../types";
import { currentMonday, isoWeek, mondayOf } from "../lib/weeks";
import { TrafficLightRow } from "./traffic-light-row";
import { StatusHistoryGrid } from "./status-history-grid";
import { StatusSnapshotDrawer } from "./status-snapshot-drawer";
import type { ProjectStatusSnapshot } from "../types";

interface Draft {
  overall_status: TrafficLight; overall_note: string | null;
  schedule_status: TrafficLight; schedule_note: string | null;
  budget_status: TrafficLight; budget_note: string | null;
  scope_status: TrafficLight; scope_note: string | null;
  resources_status: TrafficLight; resources_note: string | null;
  completed_bullets: string[];
  upcoming_bullets: string[];
}

const DEFAULT_DRAFT: Draft = {
  overall_status: "green", overall_note: null,
  schedule_status: "green", schedule_note: null,
  budget_status: "green", budget_note: null,
  scope_status: "green", scope_note: null,
  resources_status: "green", resources_note: null,
  completed_bullets: [],
  upcoming_bullets: [],
};

function fromStatus(s: ProjectWeeklyStatus): Draft {
  return {
    overall_status: s.overall_status, overall_note: s.overall_note,
    schedule_status: s.schedule_status, schedule_note: s.schedule_note,
    budget_status: s.budget_status, budget_note: s.budget_note,
    scope_status: s.scope_status, scope_note: s.scope_note,
    resources_status: s.resources_status, resources_note: s.resources_note,
    completed_bullets: s.completed_bullets ?? [],
    upcoming_bullets: s.upcoming_bullets ?? [],
  };
}

export function StatusTab({ project, onChange }: { project: Project; onChange: () => void }) {
  const [reportDate, setReportDate] = useState<string>(() => currentMonday());
  const [, setCurrent] = useState<ProjectWeeklyStatus | null>(null);
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<ProjectStatusSnapshot[]>([]);
  const [drawerKw, setDrawerKw] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const canEditCurrent = true; // server-side enforcement; UI shows Retry button defensively

  const loadStatus = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${project.id}/weekly-status/${reportDate}`,
      );
      if (res.status === 404) {
        setCurrent(null);
        setDraft(DEFAULT_DRAFT);
        return;
      }
      if (!res.ok) {
        setError(`Laden fehlgeschlagen (HTTP ${res.status})`);
        return;
      }
      const j = await res.json();
      if (j.status) {
        setCurrent(j.status as ProjectWeeklyStatus);
        setDraft(fromStatus(j.status as ProjectWeeklyStatus));
      } else {
        setCurrent(null);
        setDraft(DEFAULT_DRAFT);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Laden fehlgeschlagen");
    }
  }, [project.id, reportDate]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const loadSnapshots = useCallback(async () => {
    try {
      const res = await fetch(`/api/projektplaner/projekte/${project.id}/snapshots`);
      if (!res.ok) return;
      const j = await res.json();
      setSnapshots((j.snapshots ?? []) as ProjectStatusSnapshot[]);
    } catch {
      /* silently ignore — grid shows empty state if list never loads */
    }
  }, [project.id]);

  useEffect(() => {
    loadSnapshots();
  }, [loadSnapshots]);

  function handleDateInput(raw: string) {
    if (!raw) return;
    const snapped = mondayOf(raw);
    if (!snapped) return; // ignore invalid / partial input
    setReportDate(snapped);
  }

  function updateBullet(kind: "completed_bullets" | "upcoming_bullets", idx: number, value: string) {
    setDraft((d) => {
      const next = [...d[kind]];
      next[idx] = value;
      return { ...d, [kind]: next };
    });
  }

  function addBullet(kind: "completed_bullets" | "upcoming_bullets") {
    setDraft((d) => ({ ...d, [kind]: [...d[kind], ""] }));
  }

  function removeBullet(kind: "completed_bullets" | "upcoming_bullets", idx: number) {
    setDraft((d) => ({ ...d, [kind]: d[kind].filter((_, i) => i !== idx) }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${project.id}/weekly-status/${reportDate}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        },
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? `Speichern fehlgeschlagen (HTTP ${res.status})`);
        setSaving(false);
        return;
      }
      await loadStatus();
      await loadSnapshots();
      onChange();
      setInfo("Gespeichert");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  }

  async function exportHistoryPdf() {
    setExportingPdf(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${project.id}/snapshots/export-history`,
        { method: "POST" },
      );
      if (!res.ok) {
        setError(`Historie-Export fehlgeschlagen (HTTP ${res.status})`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `status-history-${project.name || "projekt"}-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Historie-Export fehlgeschlagen");
    } finally {
      setExportingPdf(false);
    }
  }

  async function exportPpt() {
    setExporting(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(
        `/api/projektplaner/projekte/${project.id}/weekly-status/${reportDate}/export`,
        { method: "POST" },
      );
      if (res.status === 501) {
        setInfo("Export folgt (Task 24)");
        return;
      }
      if (!res.ok) {
        setError(`Export fehlgeschlagen (HTTP ${res.status})`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `weekly-status-${project.name || "projekt"}-${reportDate}.pptx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export fehlgeschlagen");
    } finally {
      setExporting(false);
    }
  }

  const kwLabel = reportDate
    ? `KW ${String(isoWeek(reportDate)).padStart(2, "0")} (${reportDate.slice(0, 4)})`
    : "";

  return (
    <div className="p-6 text-white max-w-4xl space-y-6">
      {/* Header: report date */}
      <div className="flex items-center gap-3">
        <label className="text-base font-medium text-white/80">Report-KW</label>
        <input
          type="date"
          value={reportDate}
          onChange={(e) => handleDateInput(e.target.value)}
          className="px-3 py-1.5 text-base bg-[#0B1120] border border-[#2d3136] rounded text-white focus:outline-none focus:border-blue-500"
        />
        <span className="text-base text-white/50">{kwLabel}</span>
      </div>

      {error && (
        <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      )}
      {info && !error && (
        <div className="rounded border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-sm text-blue-200">
          {info}
        </div>
      )}

      {/* Traffic lights */}
      <div className="space-y-1 rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3">
        <TrafficLightRow
          label="Overall"
          status={draft.overall_status}
          note={draft.overall_note}
          onChange={(s, n) => setDraft((d) => ({ ...d, overall_status: s, overall_note: n }))}
        />
        <TrafficLightRow
          label="Schedule"
          status={draft.schedule_status}
          note={draft.schedule_note}
          onChange={(s, n) => setDraft((d) => ({ ...d, schedule_status: s, schedule_note: n }))}
        />
        <TrafficLightRow
          label="Budget"
          status={draft.budget_status}
          note={draft.budget_note}
          onChange={(s, n) => setDraft((d) => ({ ...d, budget_status: s, budget_note: n }))}
        />
        <TrafficLightRow
          label="Scope"
          status={draft.scope_status}
          note={draft.scope_note}
          onChange={(s, n) => setDraft((d) => ({ ...d, scope_status: s, scope_note: n }))}
        />
        <TrafficLightRow
          label="Resources"
          status={draft.resources_status}
          note={draft.resources_note}
          onChange={(s, n) => setDraft((d) => ({ ...d, resources_status: s, resources_note: n }))}
        />
      </div>

      {/* Bullets */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <BulletEditor
          title="Completed this week"
          bullets={draft.completed_bullets}
          onChange={(i, v) => updateBullet("completed_bullets", i, v)}
          onAdd={() => addBullet("completed_bullets")}
          onRemove={(i) => removeBullet("completed_bullets", i)}
        />
        <BulletEditor
          title="Upcoming next week"
          bullets={draft.upcoming_bullets}
          onChange={(i, v) => updateBullet("upcoming_bullets", i, v)}
          onAdd={() => addBullet("upcoming_bullets")}
          onRemove={(i) => removeBullet("upcoming_bullets", i)}
        />
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3 pt-2">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="px-4 py-1.5 text-base bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900 disabled:text-white/50 text-white rounded font-medium"
        >
          {saving ? "Speichert…" : "Speichern"}
        </button>
        <button
          type="button"
          onClick={exportPpt}
          disabled={exporting}
          className="px-4 py-1.5 text-base border border-[#2d3136] text-white/80 hover:bg-white/5 rounded"
        >
          {exporting ? "Exportiert…" : "Export Weekly Status Report (PPT)"}
        </button>
      </div>

      <StatusHistoryGrid
        snapshots={snapshots}
        projectId={project.id}
        onCellClick={(rd) => setDrawerKw(rd)}
        onExportPdf={exportHistoryPdf}
        exporting={exportingPdf}
      />
      <StatusSnapshotDrawer
        open={drawerKw !== null}
        onClose={() => setDrawerKw(null)}
        projectId={project.id}
        reportDate={drawerKw}
        canEdit={canEditCurrent}
      />
    </div>
  );
}

function BulletEditor({
  title,
  bullets,
  onChange,
  onAdd,
  onRemove,
}: {
  title: string;
  bullets: string[];
  onChange: (idx: number, value: string) => void;
  onAdd: () => void;
  onRemove: (idx: number) => void;
}) {
  return (
    <div className="rounded border border-[#2d3136] bg-[#1a1d21] p-4">
      <div className="text-base font-semibold text-white mb-2">{title}</div>
      <div className="space-y-2">
        {bullets.length === 0 && (
          <div className="text-sm text-white/40">Keine Einträge</div>
        )}
        {bullets.map((b, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-white/40 text-base">•</span>
            <input
              type="text"
              value={b}
              onChange={(e) => onChange(i, e.target.value)}
              className="flex-1 min-w-0 px-2 py-1 text-base bg-[#0B1120] border border-[#2d3136] rounded text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500"
              placeholder="Bullet text…"
            />
            <button
              type="button"
              onClick={() => onRemove(i)}
              className="px-2 py-1 text-white/50 hover:text-red-400"
              aria-label="Entfernen"
              title="Entfernen"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="mt-3 px-2 py-1 text-sm text-white/70 hover:text-white border border-[#2d3136] rounded hover:bg-white/5"
      >
        + Bullet
      </button>
    </div>
  );
}
