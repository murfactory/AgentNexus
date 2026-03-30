import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getTilePermissions, setTilePermissions } from "@/shared/lib/db/workspace-client";

// GET /api/workspace/tile-permissions — get current user's tile permissions
export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserByEmail(session.user.email);
    if (!user) {
        // User not yet in DB — return all tiles enabled (first login, before sync)
        return NextResponse.json({
            role: "employee",
            tiles: {
                workspace: true,
                chat: true,
                devops: true,
                factory: true,
                knowledge: true,
                agents: true,
            },
        });
    }

    const tiles = await getTilePermissions(user.id);
    return NextResponse.json({ role: user.role, tiles });
}

// PUT /api/workspace/tile-permissions — admin sets tile permissions for a user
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

    await setTilePermissions(userId, tiles);
    return NextResponse.json({ success: true });
}
