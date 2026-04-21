import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { listUsers, getUserByEmail, getUserById, updateUserRole, updateUserActive, getTilePermissions, countActiveAdmins } from "@/shared/lib/db/workspace-client";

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

    // Enrich with tile permissions (visibility + access per tile).
    const enriched = await Promise.all(
        users.map(async (u) => ({
            ...u,
            permissions: await getTilePermissions(u.id),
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

    const body = await req.json();
    const { userId } = body;

    if (!userId) {
        return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const targetUser = await getUserById(userId);
    if (!targetUser) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Update role
    if (body.role !== undefined) {
        if (!["admin", "manager", "employee"].includes(body.role)) {
            return NextResponse.json({ error: "Invalid role" }, { status: 400 });
        }

        // Prevent removing admin if it would leave fewer than 2 admins
        if (targetUser.role === "admin" && body.role !== "admin") {
            const adminCount = await countActiveAdmins();
            if (adminCount <= 2) {
                return NextResponse.json(
                    { error: "Es müssen mindestens 2 Admins vorhanden sein. Bitte ernenne zuerst einen weiteren Admin." },
                    { status: 409 }
                );
            }
        }

        await updateUserRole(userId, body.role);
    }

    // Update active status
    if (body.is_active !== undefined) {
        // Prevent deactivating an admin if it would leave fewer than 2 active admins
        if (!body.is_active && targetUser.role === "admin") {
            const adminCount = await countActiveAdmins();
            if (adminCount <= 2) {
                return NextResponse.json(
                    { error: "Es müssen mindestens 2 aktive Admins vorhanden sein. Bitte ernenne zuerst einen weiteren Admin." },
                    { status: 409 }
                );
            }
        }

        await updateUserActive(userId, body.is_active);
    }

    return NextResponse.json({ success: true });
}
