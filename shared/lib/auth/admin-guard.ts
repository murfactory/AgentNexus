import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";

/**
 * Checks if the current session user has the admin role.
 * Returns null if allowed, or a NextResponse 401/403 if denied.
 *
 * Companion to requireTileAccess for routes that are admin-only
 * regardless of tile permissions (e.g., template management).
 */
export async function requireAdmin(): Promise<NextResponse | null> {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") {
        return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
    }

    return null;
}
