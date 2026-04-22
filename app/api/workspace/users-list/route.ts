import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";

/**
 * Flat list of active users — name + email, no roles or permissions.
 * Needed by the Resource Planner & Workspace "Meine Woche" dropdown to resolve
 * user_id → display_name without requiring admin privileges.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const pool = await getPool();
  const res = await pool
    .request()
    .query(
      `SELECT id, email, display_name FROM WorkspaceUsers WHERE is_active = 1 ORDER BY display_name`,
    );
  return NextResponse.json({ users: res.recordset });
}
