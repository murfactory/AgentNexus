import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listTeamMembers } from "@/features/projektplaner/lib/db/team-repo";
import {
  updateDecision,
  deleteDecision,
  type UpdateDecisionPatch,
} from "@/features/projektplaner/lib/db/decisions-repo";
import { canEditStatus } from "@/features/projektplaner/lib/rbac";
import type { DecisionStatus } from "@/features/projektplaner/types";

const DECISION_STATUSES: DecisionStatus[] = ["open", "closed"];

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; did: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, did } = await params;
  const didNum = Number(did);
  if (!Number.isFinite(didNum)) return NextResponse.json({ error: "bad did" }, { status: 400 });

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });

  const teamMembers = await listTeamMembers(id);
  const isTeamMember = teamMembers.some((m) => m.user_id === me.id);
  const allowed = (await canEditStatus(project, me)) || isTeamMember || me.role === "admin";
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  const patch: UpdateDecisionPatch = {};

  if ("decision_text" in b) {
    if (typeof b.decision_text !== "string" || !b.decision_text.trim()) {
      return NextResponse.json({ error: "decision_text must be non-empty string" }, { status: 400 });
    }
    patch.decision_text = b.decision_text.trim();
  }
  if ("details" in b) patch.details = typeof b.details === "string" ? b.details : null;
  if ("assignee_user_id" in b) {
    patch.assignee_user_id = typeof b.assignee_user_id === "number" ? b.assignee_user_id : null;
  }
  if ("due_date" in b) patch.due_date = typeof b.due_date === "string" ? b.due_date : null;
  if ("ado_id" in b) patch.ado_id = typeof b.ado_id === "number" ? b.ado_id : null;
  if ("status" in b) {
    if (typeof b.status !== "string" || !DECISION_STATUSES.includes(b.status as DecisionStatus)) {
      return NextResponse.json({ error: "status must be open|closed" }, { status: 400 });
    }
    patch.status = b.status as DecisionStatus;
  }

  await updateDecision(didNum, patch);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; did: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, did } = await params;
  const didNum = Number(did);
  if (!Number.isFinite(didNum)) return NextResponse.json({ error: "bad did" }, { status: 400 });

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });

  const teamMembers = await listTeamMembers(id);
  const isTeamMember = teamMembers.some((m) => m.user_id === me.id);
  const allowed = (await canEditStatus(project, me)) || isTeamMember || me.role === "admin";
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  await deleteDecision(didNum);
  return NextResponse.json({ ok: true });
}
