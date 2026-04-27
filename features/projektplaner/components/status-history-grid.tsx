"use client";

import { useState, useMemo } from "react";
import type { ProjectStatusSnapshot, TrafficLight } from "../types";
import { isoWeek } from "../lib/weeks";

interface KwGroup {
  reportDate: string;
  kwLabel: string;
  latest: ProjectStatusSnapshot;
  count: number;
}

function groupByKw(snapshots: ProjectStatusSnapshot[]): KwGroup[] {
  const map = new Map<string, ProjectStatusSnapshot[]>();
  for (const s of snapshots) {
    const arr = map.get(s.report_date) ?? [];
    arr.push(s);
    map.set(s.report_date, arr);
  }
  const groups: KwGroup[] = [];
  for (const [reportDate, arr] of map) {
    arr.sort((a, b) => b.created_at.localeCompare(a.created_at));
    groups.push({
      reportDate,
      kwLabel: `KW ${String(isoWeek(reportDate)).padStart(2, "0")}`,
      latest: arr[0],
      count: arr.length,
    });
  }
  groups.sort((a, b) => b.reportDate.localeCompare(a.reportDate));
  return groups;
}

const DOT: Record<TrafficLight, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-400",
  red: "bg-red-500",
};

export function StatusHistoryGrid({
  snapshots,
  projectId: _projectId,
  onCellClick,
  onExportPdf,
  exporting,
}: {
  snapshots: ProjectStatusSnapshot[];
  projectId: string;
  onCellClick: (reportDate: string) => void;
  onExportPdf: () => void;
  exporting: boolean;
}) {
  const [showAll, setShowAll] = useState(false);

  const allGroups = useMemo(() => groupByKw(snapshots), [snapshots]);
  const groups = showAll ? allGroups : allGroups.slice(0, 12);

  if (allGroups.length === 0) {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] p-4 text-base text-white/60">
        Noch keine Snapshots — der erste Save dieser Woche legt einen an.
      </div>
    );
  }

  const rows: { key: keyof Pick<ProjectStatusSnapshot, "overall_status" | "schedule_status" | "budget_status" | "scope_status" | "resources_status">; label: string }[] = [
    { key: "overall_status", label: "Overall" },
    { key: "schedule_status", label: "Schedule" },
    { key: "budget_status", label: "Budget" },
    { key: "scope_status", label: "Scope" },
    { key: "resources_status", label: "Resources" },
  ];

  return (
    <div className="rounded border border-[#2d3136] bg-[#1a1d21] p-4 space-y-3">
      <div className="flex items-center gap-3 flex-wrap">
        <h3 className="text-base font-semibold text-white">Status-Verlauf</h3>
        <span className="text-sm text-white/50">{allGroups.length} KW · {snapshots.length} Snapshots</span>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="px-3 py-1 text-sm border border-[#2d3136] text-white/80 hover:bg-white/5 rounded"
        >
          {showAll ? "Letzte 12 KW" : "Vollständige Historie"}
        </button>
        <button
          type="button"
          onClick={onExportPdf}
          disabled={exporting}
          className="px-3 py-1 text-sm bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900 disabled:text-white/50 text-white rounded"
        >
          {exporting ? "Erzeuge PDF…" : "Historie als PDF"}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="border-collapse">
          <thead>
            <tr>
              <th className="text-left text-xs font-medium text-white/60 px-2 py-1 sticky left-0 bg-[#1a1d21] z-10 min-w-[100px]">Ampel</th>
              {groups.map((g) => (
                <th
                  key={g.reportDate}
                  className="text-xs font-medium text-white/60 px-2 py-1 whitespace-nowrap"
                  title={g.reportDate}
                >
                  {g.kwLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="text-sm text-white/80 px-2 py-1 sticky left-0 bg-[#1a1d21] z-10">{r.label}</td>
                {groups.map((g) => {
                  const status = g.latest[r.key];
                  return (
                    <td key={g.reportDate} className="px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => onCellClick(g.reportDate)}
                        className="relative inline-flex items-center justify-center w-6 h-6 hover:ring-2 hover:ring-white/30 rounded-full"
                        title={`${r.label} ${status} · ${g.kwLabel} · ${g.count} Snapshot(s)`}
                      >
                        <span className={`block w-3.5 h-3.5 rounded-full ${DOT[status]}`} />
                        {g.count > 1 && (
                          <span className="absolute -top-1 -right-1 text-[9px] font-bold text-white/80 bg-[#0B1120] rounded-full px-1 leading-tight">
                            ↻{g.count}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
