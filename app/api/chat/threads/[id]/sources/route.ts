import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getThread,
    addSource,
    listSources,
    getKnownRepo,
    getAttachment,
} from "@/shared/lib/db/chat-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";

export const runtime = "nodejs";

async function gate(): Promise<{ id: number; email: string } | { error: NextResponse }> {
    const denied = await requireTileAccess("chat");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const user = await getUserByEmail(session.user.email);
    if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { id: user.id, email: user.email };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    const thread = await getThread(u.id, id);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const sources = await listSources(u.id, id);
    return NextResponse.json({ sources });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id: threadId } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    const thread = await getThread(u.id, threadId);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as { type?: string; ref?: string };
    const type = body.type;
    const ref = (body.ref ?? "").toString().trim();
    if (!ref || (type !== "customer" && type !== "repo" && type !== "file")) {
        return NextResponse.json({ error: "invalid_source" }, { status: 400 });
    }

    let label = ref;
    if (type === "customer") {
        const c = await getCustomerBySlug(ref);
        if (!c) return NextResponse.json({ error: "customer_not_found" }, { status: 404 });
        label = c.name;
    } else if (type === "repo") {
        const r = await getKnownRepo(ref);
        if (!r || !r.is_enabled) return NextResponse.json({ error: "repo_not_found" }, { status: 404 });
        label = r.name;
    } else if (type === "file") {
        const att = await getAttachment(u.id, ref);
        if (!att || att.thread_id !== threadId) return NextResponse.json({ error: "attachment_not_found" }, { status: 404 });
        label = att.original_filename;
    }

    const created = await addSource(u.id, threadId, type, ref, label);
    if (!created) return NextResponse.json({ error: "thread_not_found" }, { status: 404 });
    return NextResponse.json({ source: created }, { status: 201 });
}
