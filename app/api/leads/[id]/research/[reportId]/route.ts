import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getResearchReport } from "@/features/leads/lib/research-queries";
import type { UserContext } from "@/features/leads/lib/types";

type Params = { params: Promise<{ id: string; reportId: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const denied = await requireTileAccess("leads");
    if (denied) return denied;
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return NextResponse.json({ error: "User not found" }, { status: 401 });
    const user: UserContext = { id: dbUser.id, email: dbUser.email, role: (dbUser.role === "admin" ? "admin" : "employee") };

    const { id, reportId } = await params;
    try {
        const report = await getResearchReport(id, reportId, user);
        if (!report) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(report);
    } catch (err: any) {
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[research/[reportId] GET]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
