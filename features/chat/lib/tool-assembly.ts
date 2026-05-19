// features/chat/lib/tool-assembly.ts
//
// Builds the ToolSet for a chat-tile streaming call by wrapping:
//   1. all Nexus-MCP tools the user has access to (in-process, via dispatchTool)
//   2. source-bound tools (per attached customer / repo source — Milestone 4)
//   3. external MCP servers toggled on for the thread (Milestone 5)
//
// Tile-gating happens at assembly time (filter), not just at dispatch time,
// so the model never sees tools it can't call.

import { tool, zodSchema, type ToolSet } from "ai";
import { TOOLS as NEXUS_TOOLS } from "@/shared/lib/mcp/tools";
import { dispatchTool } from "@/shared/lib/mcp/dispatch";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getTileAccessMap } from "@/shared/lib/db/workspace-client";
import { isMcpEnabled } from "@/shared/lib/mcp/mcp-user-settings";
import { getAllowedCustomerSlugs } from "@/shared/lib/mcp/auth/scope";

// Same admin synthetic-tile list as authenticateAndBuildContext
const ADMIN_TILES = [
    "knowledge",
    "workspace",
    "devops",
    "resource-planner",
    "projektplaner",
    "diagram-generator",
    "leads",
    "projektscoping",
    "chat",
] as const;
const PILOT_TILES = ["knowledge", "workspace", "devops", "resource-planner", "projektplaner"] as const;

/**
 * Build an MCP context for in-process dispatch from chat-tile.
 * Mirrors authenticateAndBuildContext but uses the session-derived user info
 * directly (no Entra token validation needed — the chat-tile API is already
 * gated by NextAuth + requireTileAccess).
 */
export async function buildChatMcpContext(input: {
    userId: number;
    userEmail: string;
    role: string;
}): Promise<McpContext> {
    const [tiles, mcpEnabled, allowed] = await Promise.all([
        getTileAccessMap(input.userId),
        // For the chat tile we treat MCP-tools as a core feature — the user
        // explicitly has the chat tile, so external mcp-opt-in does not block
        // tool use here. Still query the flag for audit consistency.
        isMcpEnabled(input.userEmail).catch(() => true),
        input.role === "admin" ? Promise.resolve("*" as const) : getAllowedCustomerSlugs(input.userId).catch(() => [] as string[]),
    ]);

    const tileAccess: Record<string, boolean> =
        input.role === "admin"
            ? Object.fromEntries(ADMIN_TILES.map((t) => [t, true]))
            : tiles;

    return {
        userId: input.userId,
        userEmail: input.userEmail,
        role: input.role,
        allowedCustomerSlugs: allowed,
        hasKnowledgeTile: input.role === "admin" || tiles["knowledge"] === true,
        transport: "rest",
        adoToken: "", // chat-tile does not forward the user's raw Entra token;
                     // DevOps MCP tools may error — users can attach the external
                     // DevOps MCP server (Milestone 5) which has its own auth.
        mcpEnabled: true, // chat-tile bypass — see comment above
        tileAccess,
    };
}

export interface ChatAssemblyContext {
    ctx: McpContext;
}

/**
 * Wrap every Nexus-MCP tool the user can access into an AI-SDK tool.
 * Tile-gated tools the user doesn't have are filtered out at assembly time.
 */
export function assembleNexusTools(ctx: McpContext): ToolSet {
    const tools: ToolSet = {};
    for (const def of NEXUS_TOOLS) {
        const tileAllowed = def.tile === "*"
            ? PILOT_TILES.some((t) => ctx.tileAccess[t] === true)
            : ctx.tileAccess[def.tile] === true;
        if (!tileAllowed) continue;

        tools[def.name] = tool({
            description: def.description,
            inputSchema: zodSchema(def.inputSchema as any),
            execute: async (input: unknown) => {
                const r = await dispatchTool(def.name, input, ctx);
                if (r.isError) {
                    // Surface error to the model so it can decide what to do next
                    return { error: r.errorCode, message: r.errorMessage };
                }
                return r.result;
            },
        });
    }
    return tools;
}
