import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import {
  updateMilestone,
  deleteMilestone,
  type UpdateMilestonePatch,
} from "@/features/projektplaner/lib/db/milestones-repo";
import { canEditProject } from "@/features/projektplaner/lib/rbac";
import { MILESTONE_TYPES, type MilestoneType } from "@/features/projektplaner/types";
import type { WorkspaceUser } from "@/shared/lib/db/workspace-client";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(d: unknown): d is string {
  return typeof d === "string" && DATE_RE.test(d) && !isNaN(new Date(d + "T00:00:00Z").getTime());
}

async function guard(
  projectId: string,
): Promise<{ me?: WorkspaceUser; err?: NextResponse }> {
  const session = await auth();
  if (!session?.user?.email) return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const me = await getUserByEmail(session.user.email);
  if (!me) return { err: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const denied = await requireTileAccess("projektplaner");
  if (denied) return { err: denied };
  const project = await getProject(projectId);
  if (!project) return { err: NextResponse.json({ error: "not found" }, { status: 404 }) };
  if (!(await canEditProject(project, me))) return { err: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  return { me };
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; mid: string }> },
) {
  const { id, mid } = await params;
  const { err } = await guard(id);
  if (err) return err;

  const midNum = Number(mid);
  if (!Number.isFinite(midNum) || midNum <= 0) {
    return NextResponse.json({ error: "invalid milestone id" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const patch: UpdateMilestonePatch = {};
  const { name, due_date, type, note } = body as Record<string, unknown>;

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "name must be non-empty string" }, { status: 400 });
    }
    patch.name = name.trim();
  }
  if (due_date !== undefined) {
    if (!isIsoDate(due_date)) {
      return NextResponse.json({ error: "due_date must be YYYY-MM-DD" }, { status: 400 });
    }
    patch.due_date = due_date;
  }
  if (type !== undefined) {
    if (typeof type !== "string" || !MILESTONE_TYPES.includes(type as MilestoneType)) {
      return NextResponse.json({ error: "invalid type" }, { status: 400 });
    }
    patch.type = type as MilestoneType;
  }
  if (note !== undefined) {
    if (note !== null && typeof note !== "string") {
      return NextResponse.json({ error: "note must be string or null" }, { status: 400 });
    }
    patch.note = (note as string | null) ?? null;
  }

  await updateMilestone(midNum, patch);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; mid: string }> },
) {
  const { id, mid } = await params;
  const { err } = await guard(id);
  if (err) return err;

  const midNum = Number(mid);
  if (!Number.isFinite(midNum) || midNum <= 0) {
    return NextResponse.json({ error: "invalid milestone id" }, { status: 400 });
  }

  await deleteMilestone(midNum);
  return NextResponse.json({ ok: true });
}
