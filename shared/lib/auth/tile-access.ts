import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, getTilePermissions } from "@/shared/lib/db/workspace-client";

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

    const tiles = await getTilePermissions(user.id);

    // If tile is explicitly disabled, deny access
    if (tiles[tileKey] === false) {
        return NextResponse.json(
            { error: `Access denied: You do not have permission for "${tileKey}".` },
            { status: 403 }
        );
    }

    // If tile has no entry at all (not in DB), deny access (default-deny for non-default tiles)
    if (tiles[tileKey] === undefined) {
        return NextResponse.json(
            { error: `Access denied: "${tileKey}" is not enabled for your account.` },
            { status: 403 }
        );
    }

    return null;
}
