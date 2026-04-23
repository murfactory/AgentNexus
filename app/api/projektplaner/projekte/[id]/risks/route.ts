import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listTeamMembers } from "@/features/projektplaner/lib/db/team-repo";
import {
  listRisks,
  createRisk,
  type RiskListFilter,
} from "@/features/projektplaner/lib/db/risks-repo";
import { canEditStatus } from "@/features/projektplaner/lib/rbac";
import type { RiskImpact, RiskStatus } from "@/features/projektplaner/types";

const RISK_IMPACTS: RiskImpact[] = ["low", "medium", "high"];
const RISK_STATUSES: RiskStatus[] = ["open", "mitigated", "closed"];
const FILTERS: RiskListFilter[] = ["open", "mitigated", "closed", "all"];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const url = new URL(req.url);
  const raw = url.searchParams.get("status");
  const filter: RiskListFilter = FILTERS.includes(raw as RiskListFilter)
    ? (raw as RiskListFilter)
    : "all";
  const risks = await listRisks(id, filter);
  return NextResponse.json({ risks });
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
  if (me.id == null) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const teamMembers = await listTeamMembers(id);
  const isTeamMember = teamMembers.some((m) => m.user_id === me.id);
  const allowed = (await canEditStatus(project, me)) || isTeamMember || me.role === "admin";
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  const risk_text = typeof b.risk_text === "string" ? b.risk_text.trim() : "";
  if (!risk_text) {
    return NextResponse.json({ error: "risk_text required" }, { status: 400 });
  }
  let impact: RiskImpact = "medium";
  if (b.impact !== undefined && b.impact !== null) {
    if (typeof b.impact !== "string" || !RISK_IMPACTS.includes(b.impact as RiskImpact)) {
      return NextResponse.json({ error: "impact must be low|medium|high" }, { status: 400 });
    }
    impact = b.impact as RiskImpact;
  }
  let status: RiskStatus | undefined;
  if (b.status !== undefined && b.status !== null) {
    if (typeof b.status !== "string" || !RISK_STATUSES.includes(b.status as RiskStatus)) {
      return NextResponse.json({ error: "status must be open|mitigated|closed" }, { status: 400 });
    }
    status = b.status as RiskStatus;
  }

  const risk = await createRisk(id, me.id, {
    risk_text,
    details: typeof b.details === "string" ? b.details : null,
    impact,
    mitigation: typeof b.mitigation === "string" ? b.mitigation : null,
    assignee_user_id: typeof b.assignee_user_id === "number" ? b.assignee_user_id : null,
    ado_id: typeof b.ado_id === "number" ? b.ado_id : null,
    status,
  });
  return NextResponse.json({ risk }, { status: 201 });
}
