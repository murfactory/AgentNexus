import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isMcpEnabled, setMcpEnabled } from "@/shared/lib/mcp/mcp-user-settings";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const enabled = await isMcpEnabled(session.user.email);
    return NextResponse.json({ enabled });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[API /mcp/settings GET]", message);
    return NextResponse.json({ error: "Failed to load MCP settings", detail: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.email)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { enabled } = body as { enabled: unknown };
    if (typeof enabled !== "boolean")
      return NextResponse.json({ error: "enabled must be boolean" }, { status: 400 });

    await setMcpEnabled(session.user.email, enabled);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[API /mcp/settings PATCH]", message);
    return NextResponse.json({ error: "Failed to update MCP settings", detail: message }, { status: 500 });
  }
}
