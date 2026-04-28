import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import {
  getStatus,
  upsertStatus,
  type WeeklyStatusData,
} from "@/features/projektplaner/lib/db/weekly-status-repo";
import { canEditStatus } from "@/features/projektplaner/lib/rbac";
import { mondayOf } from "@/features/projektplaner/lib/weeks";
import { renderAndStorePpt } from "@/features/projektplaner/lib/render-ppt-job";
import type { TrafficLight } from "@/features/projektplaner/types";

const TRAFFIC_LIGHTS: TrafficLight[] = ["green", "yellow", "red"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isTrafficLight(v: unknown): v is TrafficLight {
  return typeof v === "string" && TRAFFIC_LIGHTS.includes(v as TrafficLight);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; reportDate: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, reportDate } = await params;
  const status = await getStatus(id, reportDate);
  if (!status) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ status });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string; reportDate: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, reportDate } = await params;
  if (!DATE_RE.test(reportDate) || mondayOf(reportDate) !== reportDate) {
    return NextResponse.json({ error: "reportDate must be a YYYY-MM-DD Monday" }, { status: 400 });
  }

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditStatus(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (me.id == null) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;

  const lights: Array<[string, unknown]> = [
    ["overall_status", b.overall_status],
    ["schedule_status", b.schedule_status],
    ["budget_status", b.budget_status],
    ["scope_status", b.scope_status],
    ["resources_status", b.resources_status],
  ];
  for (const [field, val] of lights) {
    if (!isTrafficLight(val)) {
      return NextResponse.json({ error: `${field} must be green|yellow|red` }, { status: 400 });
    }
  }

  const noteFields = ["overall_note", "schedule_note", "budget_note", "scope_note", "resources_note"];
  for (const field of noteFields) {
    const v = b[field];
    if (v !== undefined && v !== null && typeof v !== "string") {
      return NextResponse.json({ error: `${field} must be string|null` }, { status: 400 });
    }
  }

  const completed = b.completed_bullets ?? [];
  const upcoming = b.upcoming_bullets ?? [];
  if (!isStringArray(completed)) {
    return NextResponse.json({ error: "completed_bullets must be string[]" }, { status: 400 });
  }
  if (!isStringArray(upcoming)) {
    return NextResponse.json({ error: "upcoming_bullets must be string[]" }, { status: 400 });
  }

  const data: WeeklyStatusData = {
    overall_status: b.overall_status as TrafficLight,
    overall_note: (b.overall_note as string | null | undefined) ?? null,
    schedule_status: b.schedule_status as TrafficLight,
    schedule_note: (b.schedule_note as string | null | undefined) ?? null,
    budget_status: b.budget_status as TrafficLight,
    budget_note: (b.budget_note as string | null | undefined) ?? null,
    scope_status: b.scope_status as TrafficLight,
    scope_note: (b.scope_note as string | null | undefined) ?? null,
    resources_status: b.resources_status as TrafficLight,
    resources_note: (b.resources_note as string | null | undefined) ?? null,
    completed_bullets: completed,
    upcoming_bullets: upcoming,
  };

  const { status, snapshotId } = await upsertStatus(id, reportDate, me.id, data);

  // Fire-and-forget on Azure App Service: the Node process keeps running and
  // the promise gets to complete after the response is flushed.
  // Pass the user's ADO access token explicitly — once the response has been
  // sent, the request-scoped auth context may already be torn down.
  const adoToken = session.accessToken;
  renderAndStorePpt(snapshotId, { accessToken: adoToken }).catch((err) => {
    console.error(`background PPT render failed for snapshot ${snapshotId}:`, err);
  });

  return NextResponse.json({ status, snapshotId });
}
