import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listPhases } from "@/features/projektplaner/lib/db/phases-repo";
import { listMilestones } from "@/features/projektplaner/lib/db/milestones-repo";
import { getStatus } from "@/features/projektplaner/lib/db/weekly-status-repo";
import {
  listDecisionsForPpt,
  listRisksForPpt,
} from "@/features/projektplaner/lib/devops/decisions-risks-client";
import {
  generatePptx,
  type ExportActivity,
} from "@/features/projektplaner/lib/export/pptx-generator";

// This route uses `fs`, `sharp`, and other Node-only APIs — force the Node.js
// runtime and disable static optimisation so it always executes server-side.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string; reportDate: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const me = await getUserByEmail(session.user.email);
  if (!me) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, reportDate } = await params;

  const project = await getProject(id);
  if (!project) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const status = await getStatus(id, reportDate);
  if (!status) {
    return NextResponse.json(
      { error: "status not yet captured for this week" },
      { status: 400 },
    );
  }

  const adoOpts = { accessToken: session.accessToken };
  const [phases, milestones, decisions, risksOpen] =
    await Promise.all([
      listPhases(id),
      listMilestones(id),
      listDecisionsForPpt(project.devops_project_name, project.devops_area_path, adoOpts),
      listRisksForPpt(project.devops_project_name, project.devops_area_path, adoOpts),
    ]);
  const decisionsOpen = decisions.open;
  const decisionsClosed = decisions.closed;

  // DevOps activities: the `/api/projektplaner/projekte/[id]/devops-activity`
  // endpoint is currently a stub that always returns `{ items: [] }` (see its
  // route file for the TODO). Rather than HTTP-loop back into our own process
  // we simply default to an empty list here. Once a server-side DevOps
  // list-by-area helper lands, wire it in directly (not via fetch).
  const activities: ExportActivity[] = [];

  let buf: Buffer;
  try {
    buf = await generatePptx({
      project,
      customer_name: project.customer_name,
      phases,
      milestones,
      status,
      decisionsOpen,
      decisionsClosed,
      risksOpen,
      activities,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: "export failed", detail: msg },
      { status: 500 },
    );
  }

  const slug = project.name.replace(/[^a-zA-Z0-9]/g, "_");
  // Match the Buffer→Response pattern from `app/api/workspace/export/route.ts`:
  // copy into a plain Uint8Array<ArrayBuffer>. A direct subarray view yields
  // `Uint8Array<ArrayBufferLike>`, which TS 5.9 refuses to accept as BodyInit.
  const body = new Uint8Array(buf);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="WeeklyStatus_${slug}_${reportDate}.pptx"`,
    },
  });
}
