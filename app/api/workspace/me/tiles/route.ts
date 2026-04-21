import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getTilePermissions } from "@/shared/lib/db/workspace-client";
import { TILE_KEYS } from "@/shared/lib/tiles/tile-registry";

/**
 * Returns the current user's tile visibility + access state.
 * Admins get all tiles in both lists.
 */
export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return NextResponse.json({ role: "employee", visible: [], enabled: [] });
    }

    if (user.role === "admin") {
        return NextResponse.json({
            role: "admin",
            visible: TILE_KEYS,
            enabled: TILE_KEYS,
        });
    }

    const perms = await getTilePermissions(user.id);
    const visible: string[] = [];
    const enabled: string[] = [];
    for (const key of TILE_KEYS) {
        const p = perms[key];
        if (p?.isVisible) visible.push(key);
        if (p?.isEnabled) enabled.push(key);
    }

    return NextResponse.json({ role: user.role, visible, enabled });
}
