import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getTilePermissions, setTileAccessOnly } from "@/shared/lib/db/workspace-client";
import { TILE_KEYS } from "@/shared/lib/tiles/tile-registry";

// GET /api/workspace/tile-permissions — current user's role + tile state (for client-side tile-guard).
// Kept for backward compat; new code should prefer GET /api/workspace/me/tiles.
export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return NextResponse.json({ role: "employee", tiles: {} });
    }

    if (user.role === "admin") {
        const all: Record<string, boolean> = {};
        for (const k of TILE_KEYS) all[k] = true;
        return NextResponse.json({ role: "admin", tiles: all });
    }

    const perms = await getTilePermissions(user.id);
    const tiles: Record<string, boolean> = {};
    for (const [k, p] of Object.entries(perms)) {
        tiles[k] = p.isEnabled;
    }
    return NextResponse.json({ role: user.role, tiles });
}

// PUT /api/workspace/tile-permissions — legacy endpoint, now scoped to non-registry keys
// (e.g. `customer:<slug>` access bits). Dashboard-tile permissions must go through
// PATCH /api/workspace/users/:id/tiles so they get both visibility + access set.
export async function PUT(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const currentUser = await getUserByEmail(session.user.email);
    if (!currentUser || currentUser.role !== "admin") {
        return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
    }

    const { userId, tiles } = await req.json();
    if (!userId || !tiles || typeof tiles !== "object") {
        return NextResponse.json({ error: "Invalid request: userId and tiles required" }, { status: 400 });
    }

    await setTileAccessOnly(userId, tiles);
    return NextResponse.json({ success: true });
}
