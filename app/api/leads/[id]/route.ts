import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getLeadById, updateLead, deleteLead } from "@/features/leads/lib/queries";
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

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const lead = await getLeadById(id, r.user);
        if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(lead);
    } catch (err: any) {
        console.error("[/api/leads/[id] GET]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const body = await req.json();
        const updated = await updateLead(id, body, r.user);
        if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(updated);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        console.error("[/api/leads/[id] PATCH]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const ok = await deleteLead(id, r.user);
        if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        console.error("[/api/leads/[id] DELETE]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
