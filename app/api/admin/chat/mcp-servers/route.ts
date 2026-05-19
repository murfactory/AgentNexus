import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    listExternalMcpServers,
    createExternalMcpServer,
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
    const servers = await listExternalMcpServers(true);
    return NextResponse.json({ servers });
}

export async function POST(req: NextRequest) {
    const denied = await adminGate();
    if (denied) return denied;
    const body = (await req.json().catch(() => ({}))) as any;
    if (!body.key || !body.name || !body.transport || !body.url || !body.auth_type) {
        return NextResponse.json({ error: "missing_fields" }, { status: 400 });
    }
    const created = await createExternalMcpServer({
        key: String(body.key),
        name: String(body.name),
        transport: body.transport,
        url: String(body.url),
        auth_type: body.auth_type,
        auth_secret_ref: body.auth_secret_ref ? String(body.auth_secret_ref) : null,
        is_enabled: body.is_enabled !== false,
    });
    return NextResponse.json({ server: created }, { status: 201 });
}
