// =============================================
// Admin-API: SwarmMcpConnections — get / patch / delete by id
// =============================================

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import {
    getMcpConnection,
    updateMcpConnection,
    deleteMcpConnection,
    type UpdateMcpConnectionInput,
} from '@/shared/lib/db/swarm-v3-client';

export const runtime = 'nodejs';

/** GET /api/swarm/mcp-connections/[id] */
export async function GET(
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
        return NextResponse.json({ connection: conn });
    } catch (err: any) {
        console.error('[mcp-connections/:id][GET] failed:', err?.message);
        return NextResponse.json(
            { error: err?.message ?? 'Unbekannter Fehler' },
            { status: 500 },
        );
    }
}

/** PATCH /api/swarm/mcp-connections/[id] — partial update. */
export async function PATCH(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireAdmin();
    if (denied) return denied;

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Ungültiges JSON.' }, { status: 400 });
    }

    if (body?.transport && !['http', 'sse', 'stdio'].includes(body.transport)) {
        return NextResponse.json(
            { error: 'Feld "transport" muss http | sse | stdio sein.' },
            { status: 400 },
        );
    }
    if (body?.auth_type && !['none', 'bearer', 'api_key', 'github_app'].includes(body.auth_type)) {
        return NextResponse.json(
            { error: 'Feld "auth_type" muss none | bearer | api_key | github_app sein.' },
            { status: 400 },
        );
    }

    const patch: UpdateMcpConnectionInput = {};
    for (const key of [
        'name', 'description', 'transport', 'endpoint', 'command',
        'auth_type', 'auth_secret_ref', 'icon_emoji',
    ] as const) {
        if (key in body) (patch as any)[key] = body[key];
    }
    if (typeof body.is_enabled === 'boolean') patch.is_enabled = body.is_enabled;

    try {
        const { id } = await params;
        const conn = await updateMcpConnection(id, patch);
        if (!conn) {
            return NextResponse.json({ error: 'Nicht gefunden.' }, { status: 404 });
        }
        return NextResponse.json({ connection: conn });
    } catch (err: any) {
        console.error('[mcp-connections/:id][PATCH] failed:', err?.message);
        return NextResponse.json(
            { error: err?.message ?? 'Update fehlgeschlagen.' },
            { status: 500 },
        );
    }
}

/** DELETE /api/swarm/mcp-connections/[id] — refuses to delete is_system rows. */
export async function DELETE(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireAdmin();
    if (denied) return denied;

    try {
        const { id } = await params;
        const ok = await deleteMcpConnection(id);
        if (!ok) {
            return NextResponse.json(
                { error: 'Nicht gefunden oder System-Connection (Migrationspflicht).' },
                { status: 404 },
            );
        }
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error('[mcp-connections/:id][DELETE] failed:', err?.message);
        return NextResponse.json(
            { error: err?.message ?? 'Löschen fehlgeschlagen.' },
            { status: 500 },
        );
    }
}
