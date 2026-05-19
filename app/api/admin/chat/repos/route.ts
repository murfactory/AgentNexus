import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    listKnownRepos,
    createKnownRepo,
} from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";

async function adminGate(): Promise<NextResponse | null> {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return null;
}

export async function GET() {
    const denied = await adminGate();
    if (denied) return denied;
    const repos = await listKnownRepos(true);
    return NextResponse.json({ repos });
}

export async function POST(req: NextRequest) {
    const denied = await adminGate();
    if (denied) return denied;
    const body = (await req.json().catch(() => ({}))) as any;
    if (!body.key || !body.name || !body.source || !body.owner || !body.repo_name || !body.kind) {
        return NextResponse.json({ error: "missing_fields" }, { status: 400 });
    }
    const created = await createKnownRepo({
        key: String(body.key),
        name: String(body.name),
        source: body.source,
        owner: String(body.owner),
        repo_name: String(body.repo_name),
        default_branch: body.default_branch ? String(body.default_branch) : "main",
        kind: body.kind,
        is_enabled: body.is_enabled !== false,
    });
    return NextResponse.json({ repo: created }, { status: 201 });
}
