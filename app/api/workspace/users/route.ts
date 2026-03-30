import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { listUsers, getUserByEmail, updateUserRole, getTilePermissions, setTilePermissions } from "@/shared/lib/db/workspace-client";

// GET /api/workspace/users — list all users (admin only)
export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check if user is admin
    const currentUser = await getUserByEmail(session.user.email);
    if (!currentUser || currentUser.role !== "admin") {
        return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
    }

    const users = await listUsers();

    // Enrich with tile permissions
    const enriched = await Promise.all(
        users.map(async (u) => ({
            ...u,
            tiles: await getTilePermissions(u.id),
        }))
    );

    return NextResponse.json(enriched);
}

// PATCH /api/workspace/users — update user role (admin only)
export async function PATCH(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const currentUser = await getUserByEmail(session.user.email);
    if (!currentUser || currentUser.role !== "admin") {
        return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
    }

    const { userId, role } = await req.json();

    if (!userId || !role || !["admin", "manager", "employee"].includes(role)) {
        return NextResponse.json({ error: "Invalid userId or role" }, { status: 400 });
    }

    await updateUserRole(userId, role);
    return NextResponse.json({ success: true });
}
