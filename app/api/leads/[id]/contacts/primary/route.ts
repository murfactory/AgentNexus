import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { upsertPrimaryContact } from "@/features/leads/lib/queries";
import type { UserContext } from "@/features/leads/lib/types";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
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
        if (!body?.name || typeof body.name !== "string" || !body.name.trim()) {
            return NextResponse.json({ error: "name required" }, { status: 400 });
        }
        const contact = await upsertPrimaryContact(id, {
            name: body.name.trim(),
            role: body.role ?? null,
            email: body.email ?? null,
            phone: body.phone ?? null,
        }, user);
        return NextResponse.json(contact);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[primary-contact]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
