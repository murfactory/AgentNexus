// =============================================
// Admin-API: Test an MCP-Connection (connect + list-tools + disconnect)
// =============================================

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { getMcpConnection } from '@/shared/lib/db/swarm-v3-client';
import { probeMcp } from '@/features/swarm/lib/mcp-bridge';

export const runtime = 'nodejs';

/**
 * POST /api/swarm/mcp-connections/[id]/test
 *
 * Loads the connection by id, opens a fresh transport, lists the tools,
 * and tears down the connection. Returns:
 *   { ok: boolean, toolCount: number, tools: string[], error?: string }
 *
 * No payload is required.
 */
export async function POST(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireAdmin();
    if (denied) return denied;

    try {
        const { id } = await params;
        const conn = await getMcpConnection(id);
        if (!conn) {
            return NextResponse.json({ error: 'Nicht gefunden.' }, { status: 404 });
        }

        const result = await probeMcp(conn);
        return NextResponse.json({
            ok: result.ok,
            toolCount: result.toolNames.length,
            tools: result.toolNames,
            error: result.error,
        });
    } catch (err: any) {
        console.error('[mcp-connections/:id/test] failed:', err?.message);
        return NextResponse.json(
            { error: err?.message ?? 'Test fehlgeschlagen.' },
            { status: 500 },
        );
    }
}
