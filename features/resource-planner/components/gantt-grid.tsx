"use client";
import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import type { PlannerView } from "../lib/use-planner-state";
import { WeekCell } from "./week-cell";
import { DayCell } from "./day-cell";
import { AllocationDetailsPopover } from "./allocation-details-popover";
import { AssignmentDialog } from "./assignment-dialog";
import { UserDetailSheet } from "./user-detail-sheet";
import { isoWeekOf } from "../lib/weeks";

interface Props {
  state: PlannerView;
  onMutate: () => void;
}

const DAY_LABEL = ["Mo", "Di", "Mi", "Do", "Fr"];

function addDaysIso(monday: string, days: number): string {
  const d = new Date(`${monday}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function shortDate(iso: string): string {
  // "2026-04-15" → "15.04"
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
}

export function GanttGrid({ state, onMutate }: Props) {
  const { allocations, overbookings, projects, users, weeks, weekUsageByUser, zoom } = state;

  const [dialogFor, setDialogFor] = useState<
    | { userId: number | undefined; date: string | undefined }
    | null
  >(null);
  const [detailsFor, setDetailsFor] = useState<{ userId: number; week: string } | null>(null);
  const [sheetFor, setSheetFor] = useState<number | null>(null);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const overbookedSet = useMemo(
    () => new Set(overbookings.map((o) => `${o.user_id}|${o.week_start}`)),
    [overbookings],
  );
  const userAllocMap = useMemo(() => {
    const m = new Map<string, typeof allocations>();
    for (const a of allocations) {
      const key = `${a.user_id}|${a.week_start}`;
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(a);
    }
    return m;
  }, [allocations]);

  const relevantUsers = useMemo(() => {
    const withAlloc = new Set(allocations.map((a) => a.user_id));
    if (users.length <= 25 || withAlloc.size === 0) return users;
    return users.filter((u) => withAlloc.has(u.id));
  }, [allocations, users]);

  const sheetUser = sheetFor != null ? users.find((u) => u.id === sheetFor) ?? null : null;

  if (state.loading && !allocations.length) {
    return <div className="p-6 text-sm text-slate-500">Lade…</div>;
  }
  if (state.error) {
    return <div className="p-6 text-sm text-red-400">{state.error}</div>;
  }

  const detailAllocations = detailsFor
    ? userAllocMap.get(`${detailsFor.userId}|${detailsFor.week}`) ?? []
    : [];
  const detailCapacity = detailsFor
    ? users.find((u) => u.id === detailsFor.userId)?.weekly_capacity_hours ?? 40
    : 40;

  // 1W-Modus: exact 1 week, render 5 day columns Mo–Fr.
  const isDayMode = zoom === 1 && weeks.length === 1;
  const dayMonday = isDayMode ? weeks[0] : null;
  const dayDates = dayMonday
    ? Array.from({ length: 5 }, (_, i) => ({
        index: i + 1,
        iso: addDaysIso(dayMonday, i),
        label: DAY_LABEL[i],
      }))
    : [];

  return (
    <>
      <div className="scrollbar-thin overflow-auto rounded-xl border border-white/5 bg-slate-950/40">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-950/80">
              <th className="sticky left-0 z-10 w-56 border-b border-white/5 bg-slate-950/90 px-4 py-2 text-left font-bold text-slate-400">
                Mitarbeiter
              </th>
              {isDayMode
                ? dayDates.map((d) => (
                    <th
                      key={d.iso}
                      className="min-w-[160px] border-b border-white/5 px-2 py-2 text-center font-bold text-slate-500"
                    >
                      <div>{d.label}</div>
                      <div className="text-[9px] font-normal text-slate-600">{shortDate(d.iso)}</div>
                    </th>
                  ))
                : weeks.map((w) => {
                    const iw = isoWeekOf(w);
                    return (
                      <th
                        key={w}
                        className="min-w-[128px] border-b border-white/5 px-2 py-2 text-center font-bold text-slate-500"
                      >
                        <div>KW {iw.week}</div>
                        <div className="text-[9px] font-normal text-slate-600">{w.slice(5)}</div>
                      </th>
                    );
                  })}
            </tr>
          </thead>
          <tbody>
            {relevantUsers.map((u) => (
              <tr key={u.id} className="border-b border-white/5">
                <td className="sticky left-0 z-10 whitespace-nowrap bg-slate-900/90 px-4 py-1 font-medium text-white">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        setDialogFor({ userId: u.id, date: state.anchorMonday })
                      }
                      className="flex-1 text-left hover:text-amber-300"
                      title="Neue Zuweisung für diesen Mitarbeiter"
                    >
                      👤 {u.display_name || u.email}
                    </button>
                    <button
                      onClick={() => setSheetFor(u.id)}
                      className="text-slate-500 hover:text-amber-300"
                      title="Details + Wochen-Kapazität bearbeiten"
                      aria-label={`Details ${u.display_name || u.email}`}
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {Number(u.weekly_capacity_hours)}h
                    </span>
                  </div>
                </td>
                {isDayMode
                  ? dayDates.map((d) => {
                      const wkKey = `${u.id}|${dayMonday}`;
                      const weekAllocs = userAllocMap.get(wkKey) || [];
                      return (
                        <td key={d.iso} className="border-l border-white/5 align-top">
                          <DayCell
                            allocations={weekAllocs}
                            projects={projectMap}
                            dayIndex={d.index}
                            capacityHours={Number(u.weekly_capacity_hours) || 40}
                            onClick={() =>
                              weekAllocs.length > 0
                                ? setDetailsFor({ userId: u.id, week: dayMonday! })
                                : setDialogFor({ userId: u.id, date: d.iso })
                            }
                          />
                        </td>
                      );
                    })
                  : weeks.map((w) => {
                      const key = `${u.id}|${w}`;
                      const allocs = userAllocMap.get(key) || [];
                      const usage = weekUsageByUser.get(key);
                      return (
                        <td key={w} className="border-l border-white/5 align-top">
                          <WeekCell
                            allocations={allocs}
                            projects={projectMap}
                            overbooked={overbookedSet.has(key)}
                            capacityHours={usage?.capacity ?? Number(u.weekly_capacity_hours) ?? 40}
                            onClick={() =>
                              allocs.length > 0
                                ? setDetailsFor({ userId: u.id, week: w })
                                : setDialogFor({ userId: u.id, date: w })
                            }
                          />
                        </td>
                      );
                    })}
              </tr>
            ))}
            {relevantUsers.length === 0 && (
              <tr>
                <td
                  colSpan={(isDayMode ? dayDates.length : weeks.length) + 1}
                  className="p-6 text-center text-sm text-slate-500"
                >
                  Keine Mitarbeiter aktiv — prüfe <code>WorkspaceUsers</code>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {dialogFor && (
        <AssignmentDialog
          initialUserId={dialogFor.userId}
          initialDate={dialogFor.date}
          onClose={() => setDialogFor(null)}
          onSaved={() => {
            setDialogFor(null);
            onMutate();
          }}
        />
      )}
      {detailsFor && (
        <AllocationDetailsPopover
          week={detailsFor.week}
          allocations={detailAllocations}
          projects={projectMap}
          capacityHours={detailCapacity}
          onClose={() => setDetailsFor(null)}
          onMutate={() => {
            setDetailsFor(null);
            onMutate();
          }}
          canEdit
        />
      )}
      {sheetUser && (
        <UserDetailSheet
          user={sheetUser}
          canEdit
          onClose={() => setSheetFor(null)}
          onSaved={() => {
            setSheetFor(null);
            onMutate();
          }}
        />
      )}
    </>
  );
}
