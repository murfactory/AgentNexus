import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getCapacityPlans, upsertCapacityPlan, deleteCapacityPlan } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

// GET /api/workspace/capacity?from=2026-03-01&to=2026-06-01
export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await getUserByEmail(session.user.email);
    if (!user || (user.role !== "admin" && user.role !== "manager")) {
        return NextResponse.json({ error: "Manager/Admin role required" }, { status: 403 });
    }

    try {
        const from = req.nextUrl.searchParams.get("from") || new Date().toISOString().slice(0, 10);
        const to = req.nextUrl.searchParams.get("to") || new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

        const plans = await getCapacityPlans(from, to);
        return NextResponse.json(plans);
    } catch (err: any) {
        console.error("[API /capacity GET]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

// POST /api/workspace/capacity — upsert capacity plan
export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await getUserByEmail(session.user.email);
    if (!user || (user.role !== "admin" && user.role !== "manager")) {
        return NextResponse.json({ error: "Manager/Admin role required" }, { status: 403 });
    }

    try {
        const { teamMemberId, projectId, month, plannedHours } = await req.json();
        if (!teamMemberId || !projectId || !month) {
            return NextResponse.json({ error: "teamMemberId, projectId, month required" }, { status: 400 });
        }

        await upsertCapacityPlan(teamMemberId, projectId, month, plannedHours || 0);
        return NextResponse.json({ ok: true }, { status: 201 });
    } catch (err: any) {
        console.error("[API /capacity POST]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

// DELETE /api/workspace/capacity
export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await getUserByEmail(session.user.email);
    if (!user || (user.role !== "admin" && user.role !== "manager")) {
        return NextResponse.json({ error: "Manager/Admin role required" }, { status: 403 });
    }

    try {
        const { id } = await req.json();
        if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
        await deleteCapacityPlan(id);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("[API /capacity DELETE]", err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
