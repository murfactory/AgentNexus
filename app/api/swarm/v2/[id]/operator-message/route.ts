import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { addOperatorMessage } from '@/shared/lib/db/swarm-v3-client';
import { getSwarmWorkspace } from '@/shared/lib/db/swarm-client';
import type { SwarmMessageTargetType } from '@/features/swarm/lib/types-v3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/swarm/v2/[id]/operator-message
 *
 * V3-aware operator-to-agent messaging. Schreibt in SwarmMessages mit
 * korrektem `target_type` + `from_user_id` damit der Engine-Reader
 * (`getOperatorMessagesForAgent`) sie tatsächlich findet.
 *
 * Body:
 *   { content: string, targetType: 'broadcast'|'lead'|'direct'|'channel',
 *     toAgentId?: string, channelId?: string }
 *
 * V1-Route /api/swarm/[id]/message setzte weder target_type noch from_user_id
 * → V3-Engine sah Operator-Messages nie. Diese Route fixt das.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await ctx.params;
    const workspace = await getSwarmWorkspace(id);
    if (!workspace) {
        return NextResponse.json({ error: 'Swarm not found.' }, { status: 404 });
    }
    if (workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const body = await req.json() as {
        content?: string;
        targetType?: SwarmMessageTargetType;
        toAgentId?: string;
        channelId?: string;
    };

    const content = (body.content ?? '').trim();
    if (!content) {
        return NextResponse.json({ error: 'content is required.' }, { status: 400 });
    }
    if (content.length > 5000) {
        return NextResponse.json({ error: 'Message too long (max 5000).' }, { status: 400 });
    }

    const targetType = body.targetType ?? 'broadcast';
    if (!['broadcast', 'lead', 'direct', 'channel'].includes(targetType)) {
        return NextResponse.json({ error: `Invalid targetType "${targetType}".` }, { status: 400 });
    }
    if (targetType === 'direct' && !body.toAgentId) {
        return NextResponse.json({ error: 'targetType=direct requires toAgentId.' }, { status: 400 });
    }
    if (targetType === 'channel' && !body.channelId) {
        return NextResponse.json({ error: 'targetType=channel requires channelId.' }, { status: 400 });
    }

    const result = await addOperatorMessage({
        swarmId: id,
        fromUserId: session.user.email,
        targetType,
        toAgentId: body.toAgentId ?? null,
        channelId: body.channelId ?? null,
        content,
    });

    return NextResponse.json({ ok: true, messageId: result.id });
}
