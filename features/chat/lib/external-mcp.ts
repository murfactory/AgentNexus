// features/chat/lib/external-mcp.ts
//
// Adapter: connect a ChatExternalMcpServer using the existing Swarm MCP-bridge
// (features/swarm/lib/mcp-bridge.ts) without duplicating the transport/auth
// machinery. Tool names are prefixed with the connection slug.

import { connectMcp, probeMcp, type ConnectedMcp } from "@/features/swarm/lib/mcp-bridge";
import type { McpConnection, McpTransport, McpAuthType } from "@/features/swarm/lib/types-v3";
import type { ChatExternalMcpServer } from "@/shared/lib/db/chat-client";

function toSwarmTransport(t: ChatExternalMcpServer["transport"]): McpTransport {
    if (t === "streamable-http") return "http";
    if (t === "sse") return "sse";
    return "stdio";
}

function toSwarmAuthType(a: ChatExternalMcpServer["auth_type"]): McpAuthType {
    if (a === "api-key") return "api_key";
    if (a === "bearer") return "bearer";
    return "none";
}

function toSwarmConnection(s: ChatExternalMcpServer): McpConnection {
    return {
        id: s.id,
        name: s.key,
        description: s.name,
        transport: toSwarmTransport(s.transport),
        endpoint: s.transport === "stdio" ? null : s.url,
        command: s.transport === "stdio" ? s.url : null,
        auth_type: toSwarmAuthType(s.auth_type),
        auth_secret_ref: s.auth_secret_ref,
        icon_emoji: null,
        is_enabled: s.is_enabled,
        is_system: false,
        created_at: s.created_at ?? new Date().toISOString(),
        updated_at: s.updated_at ?? new Date().toISOString(),
    };
}

export async function connectChatMcp(server: ChatExternalMcpServer): Promise<ConnectedMcp | null> {
    try {
        return await connectMcp(toSwarmConnection(server));
    } catch (err) {
        console.warn(`[external-mcp] connect failed for "${server.key}":`, err instanceof Error ? err.message : err);
        return null;
    }
}

export async function probeChatMcp(server: ChatExternalMcpServer): Promise<{ ok: boolean; toolNames: string[]; error?: string }> {
    return probeMcp(toSwarmConnection(server));
}
