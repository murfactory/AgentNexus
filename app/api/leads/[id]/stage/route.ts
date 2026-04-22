import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { changeStage } from "@/features/leads/lib/queries";
import type { UserContext } from "@/features/leads/lib/types";
import type { StageNum, CloseReason } from "@/features/leads/lib/stages";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const denied = await requireTileAccess("leads");
    if (denied) return denied;
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return NextResponse.json({ error: "User not found" }, { status: 401 });
    const user: UserContext = { id: dbUser.id, email: dbUser.email, role: (dbUser.role === "admin" ? "admin" : "employee") };

    const { id } = await params;
    try {
        const body = await req.json();
        const to = Number(body.to_stage);
        if (!Number.isInteger(to) || to < 0 || to > 9) {
            return NextResponse.json({ error: "to_stage must be 0..9" }, { status: 400 });
        }
        const reason = body.close_reason === undefined ? null : (body.close_reason as CloseReason | null);
        const updated = await changeStage(id, to as StageNum, reason, user);
        if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(updated);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "INVALID_CLOSE_REASON" || err.message === "CLOSE_REASON_NOT_ALLOWED") {
            return NextResponse.json({ error: err.message }, { status: 400 });
        }
        console.error("[/api/leads/[id]/stage POST]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
