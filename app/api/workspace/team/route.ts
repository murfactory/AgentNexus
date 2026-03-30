import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getTeamMembers, upsertTeamMember, deleteTeamMember, getTeamWorkload, getAllTimeEntriesForPeriod } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

// GET /api/workspace/team?action=members|workload|entries&from=&to=
export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const action = req.nextUrl.searchParams.get("action") || "members";

    try {
        if (action === "members") {
            const members = await getTeamMembers();
            return NextResponse.json(members);
        }

        if (action === "workload") {
            // Check manager/admin role
            const user = await getUserByEmail(session.user.email);
            if (!user || (user.role !== "admin" && user.role !== "manager")) {
                return NextResponse.json({ error: "Manager/Admin role required" }, { status: 403 });
            }

            const from = req.nextUrl.searchParams.get("from");
            const to = req.nextUrl.searchParams.get("to");
            if (!from || !to) return NextResponse.json({ error: "from and to dates required" }, { status: 400 });

            const workload = await getTeamWorkload(new Date(from), new Date(to));
            return NextResponse.json(workload);
        }

        if (action === "entries") {
            const user = await getUserByEmail(session.user.email);
            if (!user || (user.role !== "admin" && user.role !== "manager")) {
                return NextResponse.json({ error: "Manager/Admin role required" }, { status: 403 });
            }

            const from = req.nextUrl.searchParams.get("from");
            const to = req.nextUrl.searchParams.get("to");
            if (!from || !to) return NextResponse.json({ error: "from and to dates required" }, { status: 400 });

            const entries = await getAllTimeEntriesForPeriod(new Date(from), new Date(to));
            return NextResponse.json(entries);
        }

        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    } catch (err: any) {
        console.error("[API /team GET]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

// POST /api/workspace/team — upsert team member
export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") {
        return NextResponse.json({ error: "Admin role required" }, { status: 403 });
    }

    try {
        const { email, displayName, weeklyHours, teamRole, hourlyRate } = await req.json();
        if (!email || !displayName) return NextResponse.json({ error: "email and displayName required" }, { status: 400 });

        const member = await upsertTeamMember(email, displayName, weeklyHours, teamRole, hourlyRate);
        return NextResponse.json(member, { status: 201 });
    } catch (err: any) {
        console.error("[API /team POST]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

// DELETE /api/workspace/team — deactivate member
export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") {
        return NextResponse.json({ error: "Admin role required" }, { status: 403 });
    }

    try {
        const { id } = await req.json();
        if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
        await deleteTeamMember(id);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("[API /team DELETE]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
