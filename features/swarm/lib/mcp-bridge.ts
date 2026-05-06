// =============================================
// MCP-Bridge — connect external MCP servers + expose their tools to agents
// =============================================
// Wraps the official `@modelcontextprotocol/sdk` Client and turns its
// listTools() output into Vercel AI SDK `ToolSet` entries that
// generateText/streamText can call directly.
//
// IMPORTANT: Vercel AI SDK v6 (we are on 6.0.158) REMOVED the previously
// available `experimental_createMCPClient` from `'ai'`; the planned
// `'ai/mcp-stdio'` submodule no longer exists either. The MCP integration
// has been moved to a separate `@ai-sdk/mcp` package which is currently
// only published as 2.0.0-beta. Rather than pull in a beta dep, we go
// straight to the official `@modelcontextprotocol/sdk@^1.29.0` (already
// installed) and adapt its tool surface to AI-SDK ourselves. This is
// stable, supported, and the AI-SDK MCP wrapper does the same thing
// internally.
// =============================================

import { dynamicTool, jsonSchema, type ToolSet } from 'ai';
import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';

import { resolveSecretRef } from '@/shared/lib/azure/key-vault';
import type { McpConnection } from './types-v3';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ConnectedMcp {
    connection: McpConnection;
    tools: ToolSet;
    close: () => Promise<void>;
}

const PER_TOOL_TIMEOUT_MS = 30_000;
const CLIENT_INFO = { name: 'rsm-solution-nexus-swarm', version: '1.0.0' };

/**
 * Connect to one MCP server, list its tools, and return a disposable handle.
 * Tool-names are prefixed with the connection-name slug (e.g. `github.list_issues`)
 * so they don't collide across servers or with built-in tools.
 *
 * Throws on connect/list failure — callers wrap with `Promise.allSettled` so a
 * single broken server doesn't kill the whole agent.
 */
export async function connectMcp(conn: McpConnection): Promise<ConnectedMcp> {
    if (!conn.is_enabled) {
        throw new Error(`MCP connection "${conn.name}" is disabled.`);
    }

    const headers = await buildAuthHeaders(conn);

    const client = new McpClient(CLIENT_INFO, { capabilities: {} });
    const transport = await buildTransport(conn, headers);
    await client.connect(transport);

    let toolSet: ToolSet;
    try {
        const listing = await client.listTools();
        toolSet = wrapMcpTools(client, conn, listing.tools);
    } catch (err) {
        // If listTools fails, make sure we don't leak the transport.
        await safeClose(client);
        throw err;
    }

    return {
        connection: conn,
        tools: toolSet,
        close: () => safeClose(client),
    };
}

/**
 * Best-effort connect + list-tools, used by the admin "Test connection" button.
 * Always resolves — never throws.
 */
export async function probeMcp(
    conn: McpConnection,
): Promise<{ ok: boolean; toolNames: string[]; error?: string }> {
    try {
        const handle = await connectMcp(conn);
        const toolNames = Object.keys(handle.tools);
        await handle.close();
        return { ok: true, toolNames };
    } catch (err) {
        return {
            ok: false,
            toolNames: [],
            error: err instanceof Error ? err.message : String(err),
        };
    }
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

/** lower-case, replace runs of non-[a-z0-9] with `_`, trim leading/trailing `_`. */
function slugify(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

async function buildAuthHeaders(conn: McpConnection): Promise<Record<string, string>> {
    const headers: Record<string, string> = {};
    if (conn.auth_type === 'bearer' && conn.auth_secret_ref) {
        headers.Authorization = `Bearer ${await resolveSecretRef(conn.auth_secret_ref)}`;
    } else if (conn.auth_type === 'api_key' && conn.auth_secret_ref) {
        headers['X-API-Key'] = await resolveSecretRef(conn.auth_secret_ref);
    } else if (conn.auth_type === 'github_app') {
        headers.Authorization = `Bearer ${await getGitHubInstallationToken()}`;
    }
    return headers;
}

// ---------------------------------------------------------------------------
// GitHub App Auth (M3b-3)
// ---------------------------------------------------------------------------
//
// Flow:
// 1. Fetch app-id + install-id + private-key from Key Vault.
// 2. Sign a JWT (RS256) with iat=now-60s, exp=now+9min, iss=app-id.
// 3. POST /app/installations/<install-id>/access_tokens with the JWT as Bearer.
//    Receive {token, expires_at}.
// 4. Cache the installation-token in-process. Refresh when <2min remain.
//
// Conventionally the secrets are named `github-mcp-app-id`,
// `github-mcp-install-id`, `github-mcp-private-key` in Key Vault.

import { SignJWT, importPKCS8 } from 'jose';
import { createPrivateKey } from 'node:crypto';
import { getKeyVaultSecret } from '@/shared/lib/azure/key-vault';

/**
 * GitHub generiert App-Private-Keys im PKCS#1-Format
 * (`-----BEGIN RSA PRIVATE KEY-----`), `jose.importPKCS8()` will aber das
 * neuere PKCS#8-Format (`-----BEGIN PRIVATE KEY-----`). Konvertiere on-the-fly.
 */
function ensurePkcs8(pem: string): string {
    const trimmed = pem.trim();
    if (trimmed.includes('BEGIN PRIVATE KEY')) return trimmed;          // already PKCS#8
    if (trimmed.includes('BEGIN RSA PRIVATE KEY')) {
        const key = createPrivateKey({ key: trimmed, format: 'pem' });
        return key.export({ type: 'pkcs8', format: 'pem' }) as string;
    }
    throw new Error('Private-Key hat weder PKCS#1- noch PKCS#8-Header.');
}

interface CachedInstallToken {
    token: string;
    expiresAt: number; // ms epoch
}

let cachedInstallToken: CachedInstallToken | null = null;
const TOKEN_REFRESH_MARGIN_MS = 2 * 60 * 1000; // refresh 2 min before expiry

async function getGitHubInstallationToken(): Promise<string> {
    const now = Date.now();
    if (cachedInstallToken && cachedInstallToken.expiresAt - now > TOKEN_REFRESH_MARGIN_MS) {
        return cachedInstallToken.token;
    }

    const [appId, installId, privateKeyPem] = await Promise.all([
        getKeyVaultSecret('github-mcp-app-id'),
        getKeyVaultSecret('github-mcp-install-id'),
        getKeyVaultSecret('github-mcp-private-key'),
    ]);

    if (!appId || !installId || !privateKeyPem) {
        throw new Error('GitHub App credentials missing in Key Vault (expected github-mcp-app-id / install-id / private-key).');
    }

    // Sign the App-JWT.
    const privateKey = await importPKCS8(ensurePkcs8(privateKeyPem), 'RS256');
    const nowSec = Math.floor(now / 1000);
    const appJwt = await new SignJWT({})
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer(appId.trim())
        .setIssuedAt(nowSec - 60)
        .setExpirationTime(nowSec + 9 * 60)
        .sign(privateKey);

    // Exchange for an installation-access-token.
    // GitHub.com → 'https://api.github.com'.
    // GHE.com data-residency tenants (z.B. RSM auf rsm-es-microsoft.ghe.com)
    // brauchen 'https://api.<subdomain>.ghe.com'. Konfigurierbar via env.
    const apiBase = (process.env.GITHUB_API_BASE_URL ?? 'https://api.github.com').replace(/\/$/, '');
    const res = await fetch(`${apiBase}/app/installations/${encodeURIComponent(installId.trim())}/access_tokens`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${appJwt}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
    });

    if (!res.ok) {
        const body = await res.text();
        throw new Error(`GitHub App token exchange failed: ${res.status} — ${body.slice(0, 300)}`);
    }

    const data = await res.json() as { token: string; expires_at: string };
    cachedInstallToken = {
        token: data.token,
        expiresAt: new Date(data.expires_at).getTime(),
    };
    return data.token;
}

async function buildTransport(
    conn: McpConnection,
    headers: Record<string, string>,
) {
    if (conn.transport === 'stdio') {
        if (!conn.command) {
            throw new Error(`MCP "${conn.name}": stdio transport requires command.`);
        }
        const [cmd, ...args] = conn.command.trim().split(/\s+/);
        return new StdioClientTransport({ command: cmd, args });
    }

    if (!conn.endpoint) {
        throw new Error(
            `MCP "${conn.name}": ${conn.transport} transport requires endpoint.`,
        );
    }
    const url = new URL(conn.endpoint);

    if (conn.transport === 'sse') {
        return new SSEClientTransport(url, {
            requestInit: { headers },
        });
    }

    // Default: streamable HTTP (the MCP standard for HTTP-based servers).
    return new StreamableHTTPClientTransport(url, {
        requestInit: { headers },
    });
}

/**
 * Convert MCP tool descriptors to a Vercel AI SDK `ToolSet`. Tool-names are
 * prefixed with the slug of the connection-name. Each tool calls back to
 * `client.callTool()` with a 30s timeout.
 */
function wrapMcpTools(
    client: McpClient,
    conn: McpConnection,
    mcpTools: Array<{
        name: string;
        description?: string;
        inputSchema: { type: 'object'; properties?: Record<string, object>; required?: string[] };
    }>,
): ToolSet {
    const prefix = slugify(conn.name);
    const out: ToolSet = {};

    for (const t of mcpTools) {
        const fullName = `${prefix}.${t.name}`;
        out[fullName] = dynamicTool({
            description:
                t.description ?? `MCP tool "${t.name}" from server "${conn.name}".`,
            inputSchema: jsonSchema(t.inputSchema),
            execute: async (input) => {
                try {
                    const result = await client.callTool(
                        {
                            name: t.name,
                            arguments: (input ?? {}) as Record<string, unknown>,
                        },
                        undefined,
                        { timeout: PER_TOOL_TIMEOUT_MS },
                    );
                    return JSON.stringify(result);
                } catch (err) {
                    return JSON.stringify({
                        error: true,
                        message: err instanceof Error ? err.message : String(err),
                        tool: fullName,
                    });
                }
            },
        });
    }

    return out;
}

async function safeClose(client: McpClient): Promise<void> {
    try {
        await client.close();
    } catch {
        // ignore — best-effort
    }
}
