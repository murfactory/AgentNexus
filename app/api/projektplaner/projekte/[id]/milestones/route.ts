import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { createMilestone } from "@/features/projektplaner/lib/db/milestones-repo";
import { canEditProject } from "@/features/projektplaner/lib/rbac";
import { MILESTONE_TYPES, type MilestoneType } from "@/features/projektplaner/types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(d: unknown): d is string {
  return typeof d === "string" && DATE_RE.test(d) && !isNaN(new Date(d + "T00:00:00Z").getTime());
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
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
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const { name, due_date, type, note } = body as Record<string, unknown>;
  if (typeof name !== "string" || !name.trim()) {
    return NextResponse.json({ error: "name required" }, { status: 400 });
  }
  if (!isIsoDate(due_date)) {
    return NextResponse.json({ error: "due_date must be YYYY-MM-DD" }, { status: 400 });
  }
  if (typeof type !== "string" || !MILESTONE_TYPES.includes(type as MilestoneType)) {
    return NextResponse.json({ error: "invalid type" }, { status: 400 });
  }
  if (note !== undefined && note !== null && typeof note !== "string") {
    return NextResponse.json({ error: "note must be string or null" }, { status: 400 });
  }

  const milestone = await createMilestone(id, {
    name: name.trim(),
    due_date,
    type: type as MilestoneType,
    note: (note as string | null | undefined) ?? null,
  });
  return NextResponse.json({ milestone }, { status: 201 });
}
