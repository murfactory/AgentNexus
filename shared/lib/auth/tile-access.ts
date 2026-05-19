import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getTileAccessMap } from "@/shared/lib/db/workspace-client";

/**
 * Non-throwing tile access check by email and tile key.
 * Admins always have access. Returns false if user is not found.
 * Used by the MCP route for per-tool tile gating (Bearer-token auth context,
 * where session cookies are unavailable).
 */
export async function hasTileAccess(userEmail: string, tileKey: string): Promise<boolean> {
    const user = await getUserByEmail(userEmail);
    if (!user) return false;
    if (user.role === "admin") return true;
    const tiles = await getTileAccessMap(user.id);
    return tiles[tileKey] === true;
}

/**
 * Route-to-tile mapping: which tile key governs access to which API routes.
 */
const ROUTE_TILE_MAP: Record<string, string> = {
    "/api/workspace": "workspace",
    "/api/al-app-factory": "al-app-factory",
    "/api/devops": "devops",
    "/api/swarm": "factory",
    "/api/knowledge-base": "knowledge",
    "/api/agents": "agents",
    "/api/dev-board": "dev-board",
    "/api/doc-generator": "doc-generator",
    "/api/diagram-generator": "diagram-generator",
    "/api/mcp": "knowledge",
    "/api/public/v1": "knowledge",
    "/api/leads": "leads",
    "/api/projektscoping": "projektscoping",
    "/api/projektplaner": "projektplaner",
    // Chat-Tile — sub-prefixes only, the legacy "/api/chat" endpoint keeps
    // gating on "knowledge" inline until it is removed in M8.
    "/api/chat/threads": "chat",
    "/api/chat/attachments": "chat",
    "/api/chat/sources": "chat",
    "/api/chat/mcp-servers": "chat",
    "/api/admin/chat": "chat",
};

/**
 * Resolves which tile key a given pathname requires.
 */
export function getTileForRoute(pathname: string): string | null {
    for (const [prefix, tile] of Object.entries(ROUTE_TILE_MAP)) {
        if (pathname.startsWith(prefix)) return tile;
    }
    return null;
}

/**
 * Checks if the current session user has access to a specific tile.
 * Returns null if access is granted, or a NextResponse 403 if denied.
 */
export async function requireTileAccess(tileKey: string): Promise<NextResponse | null> {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 401 });
    }

    // Admins always have access to all tiles
    if (user.role === "admin") return null;

    const tiles = await getTileAccessMap(user.id);

    // Only is_enabled grants access. Missing entries = no access (opt-in policy).
    if (tiles[tileKey] !== true) {
        return NextResponse.json(
            { error: `Access denied: "${tileKey}" is not enabled for your account.` },
            { status: 403 }
        );
    }

    return null;
}
