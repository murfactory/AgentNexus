import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listUsers } from "@/shared/lib/db/workspace-client";

/**
 * Minimal list of active workspace users for folder-sharing dropdowns.
 * Returns id, email, display_name only — no role / permissions / tokens.
 * Gated by diagram-generator tile access (not admin-only).
 */
export async function GET() {
    const denied = await requireTileAccess("diagram-generator");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const users = await listUsers();
    const slim = users
        .filter((u) => u.is_active !== false)
        .map((u) => ({
            id: u.id,
            email: u.email,
            display_name: u.display_name ?? null,
        }));

    return NextResponse.json({ users: slim });
}
