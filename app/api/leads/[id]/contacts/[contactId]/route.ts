import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { updateContact, deleteContact } from "@/features/leads/lib/contacts-queries";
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

type Params = { params: Promise<{ id: string; contactId: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id, contactId } = await params;
    try {
        const body = await req.json();
        const updated = await updateContact(id, contactId, body, r.user);
        if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(updated);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[contacts PATCH]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id, contactId } = await params;
    try {
        const ok = await deleteContact(id, contactId, r.user);
        if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[contacts DELETE]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
