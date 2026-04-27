import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listAllocations } from "@/features/resource-planner/lib/allocations-repo";
import { listPlannableProjects } from "@/features/resource-planner/lib/projects-source";
import {
  currentMondayIso,
  weekRangeIso,
  addWeeksIso,
} from "@/features/resource-planner/lib/weeks";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const from = currentMondayIso();
  const to = addWeeksIso(from, 3); // 4 weeks total: current + 3
  const weeksList = weekRangeIso(from, to);
  const allocations = await listAllocations({ from, to, user_ids: [me.id] });
  const projects = await listPlannableProjects(me.id);
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  const weeks = weeksList.map((wk) => {
    const rows = allocations.filter((a) => a.week_start === wk);
    const total = rows.reduce((s, r) => s + Number(r.hours), 0);
    const breakdown = rows.map((r) => ({
      allocation_type: r.allocation_type,
      project_id: r.project_id,
      project_name: r.project_id ? projectMap.get(r.project_id)?.name ?? "Unbekannt" : null,
      color: r.project_id ? projectMap.get(r.project_id)?.color ?? null : null,
      hours: Number(r.hours),
    }));
    return { week_start: wk, total_hours: total, breakdown };
  });

  return NextResponse.json({ from, to, weeks });
}
