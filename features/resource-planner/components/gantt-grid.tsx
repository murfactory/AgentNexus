"use client";
import { useMemo, useState } from "react";
import type { PlannerView } from "../lib/use-planner-state";
import { WeekCell } from "./week-cell";
import { AllocationDetailsPopover } from "./allocation-details-popover";
import { AssignmentDialog } from "./assignment-dialog";
import { isoWeekOf } from "../lib/weeks";

interface Props {
  state: PlannerView;
  onMutate: () => void;
}

export function GanttGrid({ state, onMutate }: Props) {
  const { allocations, overbookings, projects, users, weeks } = state;

  const [dialogFor, setDialogFor] = useState<
    | { userId: number | undefined; week: string | undefined }
    | null
  >(null);
  const [detailsFor, setDetailsFor] = useState<{ userId: number; week: string } | null>(null);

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

  // Show all users if the team is small, otherwise only those with any allocation in range.
  // Avoids overwhelming the grid on first load before anything is planned.
  const relevantUsers = useMemo(() => {
    const withAlloc = new Set(allocations.map((a) => a.user_id));
    if (users.length <= 25 || withAlloc.size === 0) return users;
    return users.filter((u) => withAlloc.has(u.id));
  }, [allocations, users]);

  if (state.loading && !allocations.length) {
    return <div className="p-6 text-sm text-slate-500">Lade…</div>;
  }
  if (state.error) {
    return <div className="p-6 text-sm text-red-400">{state.error}</div>;
  }

  const detailAllocations = detailsFor
    ? userAllocMap.get(`${detailsFor.userId}|${detailsFor.week}`) ?? []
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
              {weeks.map((w) => {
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
                  <button
                    onClick={() =>
                      setDialogFor({ userId: u.id, week: state.anchorMonday })
                    }
                    className="w-full text-left hover:text-amber-300"
                    title="Neue Zuweisung für diesen Mitarbeiter"
                  >
                    👤 {u.display_name || u.email}
                  </button>
                </td>
                {weeks.map((w) => {
                  const key = `${u.id}|${w}`;
                  const allocs = userAllocMap.get(key) || [];
                  return (
                    <td key={w} className="border-l border-white/5 align-top">
                      <WeekCell
                        allocations={allocs}
                        projects={projectMap}
                        overbooked={overbookedSet.has(key)}
                        onClick={() =>
                          allocs.length > 0
                            ? setDetailsFor({ userId: u.id, week: w })
                            : setDialogFor({ userId: u.id, week: w })
                        }
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
            {relevantUsers.length === 0 && (
              <tr>
                <td colSpan={weeks.length + 1} className="p-6 text-center text-sm text-slate-500">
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
          initialWeek={dialogFor.week}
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
          onClose={() => setDetailsFor(null)}
          onMutate={() => {
            setDetailsFor(null);
            onMutate();
          }}
          canEdit
        />
      )}
    </>
  );
}
