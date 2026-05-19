import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    listThreads,
    createThread,
    addSource,
    getKnownRepo,
} from "@/shared/lib/db/chat-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { DEFAULT_CHAT_MODEL } from "@/shared/config/defaults";

export const runtime = "nodejs";

async function gate(): Promise<{ id: number; email: string } | { error: NextResponse }> {
    const denied = await requireTileAccess("chat");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id, email: user.email };
}

export async function GET() {
    const u = await gate();
    if ("error" in u) return u.error;
    const threads = await listThreads(u.id);
    return NextResponse.json({ threads });
}

interface InitialSource {
    type: "customer" | "repo";
    ref: string;
}

export async function POST(req: NextRequest) {
    const u = await gate();
    if ("error" in u) return u.error;

    const body = (await req.json().catch(() => ({}))) as {
        title?: string | null;
        model?: string;
        initialSources?: InitialSource[];
    };

    const model = (body.model && body.model.trim().length > 0) ? body.model : DEFAULT_CHAT_MODEL;
    const title = body.title ?? null;

    const thread = await createThread(u.id, model, title);

    if (Array.isArray(body.initialSources)) {
        for (const s of body.initialSources) {
            if (!s || (s.type !== "customer" && s.type !== "repo") || !s.ref) continue;
            let label = s.ref;
            if (s.type === "customer") {
                const c = await getCustomerBySlug(s.ref);
                if (!c) continue;
                label = c.name;
            } else if (s.type === "repo") {
                const r = await getKnownRepo(s.ref);
                if (!r || !r.is_enabled) continue;
                label = r.name;
            }
            await addSource(u.id, thread.id, s.type, s.ref, label);
        }
    }

    return NextResponse.json({ thread }, { status: 201 });
}
