import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listLeads, createLead } from "@/features/leads/lib/queries";
import type { StageNum } from "@/features/leads/lib/stages";
import type { UserContext } from "@/features/leads/lib/types";

async function getUser(): Promise<{ user: UserContext } | { error: NextResponse }> {
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const denied = await requireTileAccess("leads");
    if (denied) return { error: denied };
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { user: { id: dbUser.id, email: dbUser.email, role: (dbUser.role === "admin" ? "admin" : "employee") } };
}

export async function GET(req: NextRequest) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { user } = r;
    const sp = req.nextUrl.searchParams;
    const stageStr = sp.get("stage");
    const ownerStr = sp.get("owner");
    const q = sp.get("q") ?? undefined;
    const filter = {
        stage: stageStr !== null ? (Number(stageStr) as StageNum) : undefined,
        ownerUserId: ownerStr === "me" ? ("me" as const) : (ownerStr ? Number(ownerStr) : undefined),
        q,
    };
    try {
        const leads = await listLeads(user, filter);
        return NextResponse.json({ leads, total: leads.length });
    } catch (err: any) {
        console.error("[/api/leads GET]", err);
        return NextResponse.json({ error: "Failed to list leads", detail: err.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { user } = r;
    try {
        const body = await req.json();
        if (!body?.company_name || typeof body.company_name !== "string" || body.company_name.trim().length === 0) {
            return NextResponse.json({ error: "company_name required" }, { status: 400 });
        }
        const lead = await createLead({
            company_name: body.company_name.trim(),
            website: body.website ?? null,
            industry: body.industry ?? null,
            owner_user_id: body.owner_user_id ?? undefined,
            is_private: !!body.is_private,
            primary_contact: body.primary_contact ?? undefined,
        }, user);
        return NextResponse.json(lead, { status: 201 });
    } catch (err: any) {
        console.error("[/api/leads POST]", err);
        return NextResponse.json({ error: "Failed to create lead", detail: err.message }, { status: 500 });
    }
}
