import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listContacts, createContact } from "@/features/leads/lib/contacts-queries";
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
        const contacts = await listContacts(id, r.user);
        return NextResponse.json({ contacts });
    } catch (err: any) {
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[/api/leads/[id]/contacts GET]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const body = await req.json();
        if (!body?.name || typeof body.name !== "string" || !body.name.trim()) {
            return NextResponse.json({ error: "name required" }, { status: 400 });
        }
        const contact = await createContact(id, {
            name: body.name.trim(),
            role: body.role ?? null,
            email: body.email ?? null,
            phone: body.phone ?? null,
            linkedin: body.linkedin ?? null,
            is_primary: !!body.is_primary,
            note: body.note ?? null,
        }, r.user);
        return NextResponse.json(contact, { status: 201 });
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[/api/leads/[id]/contacts POST]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
