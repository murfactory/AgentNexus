import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";
import {
  getUserByEmail,
  upsertTeamMember,
} from "@/shared/lib/db/workspace-client";
import { loadActor, isManagerOrAdmin } from "@/features/resource-planner/lib/rbac";

const ROLE_VALUES = ["pm", "po", "consultant", "dev", "tester"] as const;
type RPRole = (typeof ROLE_VALUES)[number];

type ParamCtx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: ParamCtx) {
  const { id } = await ctx.params;
  const userIdNum = Number(id);
  if (!Number.isFinite(userIdNum)) {
    return NextResponse.json({ error: "invalid user id" }, { status: 400 });
  }

  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const actor = await loadActor(me.id, me.role);
  if (!isManagerOrAdmin(actor)) {
    return NextResponse.json({ error: "forbidden: admin/manager only" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const { weekly_capacity_hours, team_role } = body as Record<string, unknown>;

  let nextHours: number | undefined;
  if (weekly_capacity_hours !== undefined) {
    if (
      typeof weekly_capacity_hours !== "number" ||
      weekly_capacity_hours < 0 ||
      weekly_capacity_hours > 168 ||
      weekly_capacity_hours * 4 !== Math.floor(weekly_capacity_hours * 4)
    ) {
      return NextResponse.json(
        { error: "weekly_capacity_hours invalid (0..168, 0.25 steps)" },
        { status: 400 },
      );
    }
    nextHours = weekly_capacity_hours;
  }

  let nextRole: RPRole | undefined;
  if (team_role !== undefined) {
    if (typeof team_role !== "string" || !(ROLE_VALUES as readonly string[]).includes(team_role)) {
      return NextResponse.json(
        { error: `team_role must be one of ${ROLE_VALUES.join(", ")}` },
        { status: 400 },
      );
    }
    nextRole = team_role as RPRole;
  }

  if (nextHours === undefined && nextRole === undefined) {
    return NextResponse.json({ error: "nothing to patch" }, { status: 400 });
  }

  const pool = await getPool();
  const userRes = await pool
    .request()
    .input("id", userIdNum)
    .query(`SELECT email, display_name FROM WorkspaceUsers WHERE id = @id`);
  if (!userRes.recordset[0]) {
    return NextResponse.json({ error: "user not found" }, { status: 404 });
  }
  const userEmail = String(userRes.recordset[0].email);
  const userDisplayName = String(userRes.recordset[0].display_name ?? userEmail);

  // Read current team-member row to keep untouched fields stable.
  const existing = await pool
    .request()
    .input("email", userEmail)
    .query(`SELECT weekly_capacity_hours, team_role, hourly_rate FROM WorkspaceTeamMembers WHERE user_email = @email`);
  const cur = existing.recordset[0] as
    | { weekly_capacity_hours: number; team_role: string; hourly_rate: number }
    | undefined;

  const finalHours = nextHours ?? Number(cur?.weekly_capacity_hours ?? 40);
  const finalRole = nextRole ?? (String(cur?.team_role ?? "consultant") as RPRole);
  const finalRate = Number(cur?.hourly_rate ?? 0);

  await upsertTeamMember(userEmail, userDisplayName, finalHours, finalRole, finalRate);

  return NextResponse.json({
    ok: true,
    user_id: userIdNum,
    weekly_capacity_hours: finalHours,
    team_role: finalRole,
  });
}
