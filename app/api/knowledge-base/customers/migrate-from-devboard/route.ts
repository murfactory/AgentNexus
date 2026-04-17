// app/api/knowledge-base/customers/migrate-from-devboard/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { migrateCustomersFromDevBoard } from "@/shared/lib/db/customers-migration";

export async function POST(_req: NextRequest) {
  // admin only — pattern matches app/api/workspace/users/route.ts
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const currentUser = await getUserByEmail(session.user.email);
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
  }

  const result = await migrateCustomersFromDevBoard();
  return NextResponse.json(result);
}
