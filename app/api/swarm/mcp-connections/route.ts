// =============================================
// Admin-API: SwarmMcpConnections — list + create
// =============================================
// All routes are admin-only. UI under /admin/mcp-servers (M3b-2) consumes
// these endpoints; for M3b-1 they enable smoketests via curl.
// =============================================

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import {
    listMcpConnections,
    createMcpConnection,
    type CreateMcpConnectionInput,
} from '@/shared/lib/db/swarm-v3-client';

export const runtime = 'nodejs';

/** GET /api/swarm/mcp-connections → all connections, ordered by name. */
export async function GET() {
    const denied = await requireAdmin();
    if (denied) return denied;

    try {
        const connections = await listMcpConnections();
        return NextResponse.json({ connections });
    } catch (err: any) {
        console.error('[mcp-connections][GET] failed:', err?.message);
        return NextResponse.json(
            { error: err?.message ?? 'Unbekannter Fehler' },
            { status: 500 },
        );
    }
}

/** POST /api/swarm/mcp-connections → create a new (non-system) connection. */
export async function POST(req: NextRequest) {
    const denied = await requireAdmin();
    if (denied) return denied;

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ungültiges JSON.' }, { status: 400 });
    }

    if (!body?.name || typeof body.name !== 'string') {
        return NextResponse.json({ error: 'Feld "name" fehlt.' }, { status: 400 });
    }
    if (!['http', 'sse', 'stdio'].includes(body.transport)) {
        return NextResponse.json(
            { error: 'Feld "transport" muss http | sse | stdio sein.' },
            { status: 400 },
        );
    }
    if (!['none', 'bearer', 'api_key', 'github_app'].includes(body.auth_type)) {
        return NextResponse.json(
            { error: 'Feld "auth_type" muss none | bearer | api_key | github_app sein.' },
            { status: 400 },
        );
    }
    if (body.transport === 'stdio' && !body.command) {
        return NextResponse.json(
            { error: 'stdio-transport benötigt das Feld "command".' },
            { status: 400 },
        );
    }
    if (body.transport !== 'stdio' && !body.endpoint) {
        return NextResponse.json(
            { error: `${body.transport}-transport benötigt das Feld "endpoint".` },
            { status: 400 },
        );
    }
    if ((body.auth_type === 'bearer' || body.auth_type === 'api_key') && !body.auth_secret_ref) {
        return NextResponse.json(
            { error: `auth_type=${body.auth_type} benötigt "auth_secret_ref".` },
            { status: 400 },
        );
    }

    const input: CreateMcpConnectionInput = {
        name: body.name,
        description: body.description ?? null,
        transport: body.transport,
        endpoint: body.endpoint ?? null,
        command: body.command ?? null,
        auth_type: body.auth_type,
        auth_secret_ref: body.auth_secret_ref ?? null,
        icon_emoji: body.icon_emoji ?? null,
        is_enabled: body.is_enabled !== false,
        // is_system stays false for user-created connections; system rows
        // come only from migrations.
        is_system: false,
    };

    try {
        const connection = await createMcpConnection(input);
        return NextResponse.json({ connection }, { status: 201 });
    } catch (err: any) {
        console.error('[mcp-connections][POST] failed:', err?.message);
        // Most likely cause: UNIQUE-constraint violation on `name`.
        return NextResponse.json(
            { error: err?.message ?? 'Konnte Connection nicht anlegen.' },
            { status: 500 },
        );
    }
}
