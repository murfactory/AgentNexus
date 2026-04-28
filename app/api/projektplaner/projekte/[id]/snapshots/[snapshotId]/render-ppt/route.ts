import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { getSnapshot } from "@/features/projektplaner/lib/db/snapshots-repo";
import { canEditStatus } from "@/features/projektplaner/lib/rbac";
import { renderAndStorePpt } from "@/features/projektplaner/lib/render-ppt-job";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string; snapshotId: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id, snapshotId } = await params;
  const sid = Number(snapshotId);
  if (!Number.isFinite(sid)) return NextResponse.json({ error: "bad snapshotId" }, { status: 400 });

  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canEditStatus(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const snap = await getSnapshot(sid);
  if (!snap || snap.project_id !== id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  try {
    await renderAndStorePpt(sid, { accessToken: session.accessToken });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: "render failed", detail: msg }, { status: 500 });
  }
}
