import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listTeamMembers } from "@/features/projektplaner/lib/db/team-repo";
import {
  updateRisk,
  deleteRisk,
  type UpdateRiskPatch,
} from "@/features/projektplaner/lib/db/risks-repo";
import { canEditStatus } from "@/features/projektplaner/lib/rbac";
import type { RiskImpact, RiskStatus } from "@/features/projektplaner/types";

const RISK_IMPACTS: RiskImpact[] = ["low", "medium", "high"];
const RISK_STATUSES: RiskStatus[] = ["open", "mitigated", "closed"];

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; rid: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, rid } = await params;
  const ridNum = Number(rid);
  if (!Number.isFinite(ridNum)) return NextResponse.json({ error: "bad rid" }, { status: 400 });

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
  const patch: UpdateRiskPatch = {};

  if ("risk_text" in b) {
    if (typeof b.risk_text !== "string" || !b.risk_text.trim()) {
      return NextResponse.json({ error: "risk_text must be non-empty string" }, { status: 400 });
    }
    patch.risk_text = b.risk_text.trim();
  }
  if ("details" in b) patch.details = typeof b.details === "string" ? b.details : null;
  if ("impact" in b) {
    if (typeof b.impact !== "string" || !RISK_IMPACTS.includes(b.impact as RiskImpact)) {
      return NextResponse.json({ error: "impact must be low|medium|high" }, { status: 400 });
    }
    patch.impact = b.impact as RiskImpact;
  }
  if ("mitigation" in b) {
    patch.mitigation = typeof b.mitigation === "string" ? b.mitigation : null;
  }
  if ("assignee_user_id" in b) {
    patch.assignee_user_id = typeof b.assignee_user_id === "number" ? b.assignee_user_id : null;
  }
  if ("ado_id" in b) patch.ado_id = typeof b.ado_id === "number" ? b.ado_id : null;
  if ("status" in b) {
    if (typeof b.status !== "string" || !RISK_STATUSES.includes(b.status as RiskStatus)) {
      return NextResponse.json({ error: "status must be open|mitigated|closed" }, { status: 400 });
    }
    patch.status = b.status as RiskStatus;
  }

  await updateRisk(ridNum, patch);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; rid: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, rid } = await params;
  const ridNum = Number(rid);
  if (!Number.isFinite(ridNum)) return NextResponse.json({ error: "bad rid" }, { status: 400 });

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });

  const teamMembers = await listTeamMembers(id);
  const isTeamMember = teamMembers.some((m) => m.user_id === me.id);
  const allowed = (await canEditStatus(project, me)) || isTeamMember || me.role === "admin";
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  await deleteRisk(ridNum);
  return NextResponse.json({ ok: true });
}
