import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listPhases, replacePhases, type PhaseInput } from "@/features/projektplaner/lib/db/phases-repo";
import { canEditProject } from "@/features/projektplaner/lib/rbac";
import { PHASE_KEYS, type PhaseKey } from "@/features/projektplaner/types";
import { mondayOf } from "@/features/projektplaner/lib/weeks";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(d: unknown): d is string {
  return typeof d === "string" && DATE_RE.test(d) && !isNaN(new Date(d + "T00:00:00Z").getTime());
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditProject(project, me))) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.phases)) {
    return NextResponse.json({ error: "phases array required" }, { status: 400 });
  }

  const phases: PhaseInput[] = [];
  const seen = new Set<PhaseKey>();
  for (const [i, raw] of (body.phases as unknown[]).entries()) {
    if (!raw || typeof raw !== "object") {
      return NextResponse.json({ error: `phases[${i}] must be an object` }, { status: 400 });
    }
    const { phase_key, start_week, end_week } = raw as Record<string, unknown>;
    if (typeof phase_key !== "string" || !PHASE_KEYS.includes(phase_key as PhaseKey)) {
      return NextResponse.json({ error: `phases[${i}].phase_key invalid` }, { status: 400 });
    }
    if (seen.has(phase_key as PhaseKey)) {
      return NextResponse.json({ error: `phases[${i}].phase_key duplicate: ${phase_key}` }, { status: 400 });
    }
    seen.add(phase_key as PhaseKey);
    if (!isIsoDate(start_week) || mondayOf(start_week) !== start_week) {
      return NextResponse.json({ error: `phases[${i}].start_week must be YYYY-MM-DD Monday` }, { status: 400 });
    }
    if (!isIsoDate(end_week) || mondayOf(end_week) !== end_week) {
      return NextResponse.json({ error: `phases[${i}].end_week must be YYYY-MM-DD Monday` }, { status: 400 });
    }
    if (start_week > end_week) {
      return NextResponse.json({ error: `phases[${i}] start_week > end_week` }, { status: 400 });
    }
    phases.push({ phase_key: phase_key as PhaseKey, start_week, end_week });
  }

  await replacePhases(id, phases);
  const updated = await listPhases(id);
  return NextResponse.json({ phases: updated });
}
