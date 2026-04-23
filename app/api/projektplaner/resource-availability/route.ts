import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getResourceAvailability } from "@/shared/lib/planner";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const url = new URL(req.url);
  const ids = (url.searchParams.get("user_ids") ?? "").split(",").map(s => Number(s)).filter(Number.isFinite);
  const from = url.searchParams.get("week_from") ?? "";
  const to = url.searchParams.get("week_to") ?? "";
  if (!ids.length || !from || !to) return NextResponse.json({ error: "user_ids, week_from, week_to required" }, { status: 400 });
  const entries = await getResourceAvailability(ids, from, to);
  return NextResponse.json({ entries });
}
