import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listStatusHistory } from "@/features/projektplaner/lib/db/weekly-status-repo";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const url = new URL(req.url);
  const limitRaw = url.searchParams.get("limit");
  const parsed = limitRaw ? Number(limitRaw) : 10;
  const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 200) : 10;

  const history = await listStatusHistory(id, limit);
  return NextResponse.json({ history });
}
