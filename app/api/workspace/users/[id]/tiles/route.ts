import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getUserById, setTilePermissions, getTilePermissions, type TilePermission } from "@/shared/lib/db/workspace-client";
import { isKnownTileKey } from "@/shared/lib/tiles/tile-registry";

interface PermissionInput {
    tileKey: string;
    isVisible: boolean;
    isEnabled: boolean;
}

/**
 * PATCH /api/workspace/users/:id/tiles
 * Body: { permissions: [{ tileKey, isVisible, isEnabled }, ...] }
 * Admin-only. Sets visibility + access per tile for the target user via UPSERT.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const currentUser = await getUserByEmail(session.user.email);
    if (!currentUser || currentUser.role !== "admin") {
        return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
    }

    const { id } = await params;
    const userId = Number(id);
    if (!Number.isFinite(userId)) {
        return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    }

    const target = await getUserById(userId);
    if (!target) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Admins ignore the table entirely — disallow accidental writes.
    if (target.role === "admin") {
        return NextResponse.json(
            { error: "Admin-Benutzer haben immer vollen Zugriff — Kachel-Permissions werden ignoriert." },
            { status: 400 }
        );
    }

    const body = await req.json();
    const input = body?.permissions as PermissionInput[] | undefined;
    if (!Array.isArray(input)) {
        return NextResponse.json({ error: "Invalid body: permissions array required" }, { status: 400 });
    }

    const sanitized: Record<string, TilePermission> = {};
    for (const p of input) {
        if (!p.tileKey || !isKnownTileKey(p.tileKey)) continue;
        sanitized[p.tileKey] = {
            isVisible: !!p.isVisible,
            isEnabled: !!p.isEnabled,
        };
    }

    await setTilePermissions(userId, sanitized);
    const updated = await getTilePermissions(userId);
    return NextResponse.json({ success: true, permissions: updated });
}
