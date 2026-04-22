import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    addSwarmMessageV2,
    getChannelMessages,
    getSwarmFullStateV2,
} from '@/shared/lib/db/swarm-v2-client';

async function authorize(
    swarmId: string,
    channelId: string,
): Promise<
    | { ok: true; email: string; channelName: string }
    | { ok: false; res: NextResponse }
> {
    const denied = await requireTileAccess('factory');
    if (denied) return { ok: false, res: denied };

    const session = await auth();
    if (!session?.user?.email) {
        return {
            ok: false,
            res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
        };
    }

    const state = await getSwarmFullStateV2(swarmId);
    if (!state) {
        return {
            ok: false,
            res: NextResponse.json({ error: 'Not found' }, { status: 404 }),
        };
    }
    if (state.workspace.user_id !== session.user.email) {
        return {
            ok: false,
            res: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
        };
    }

    const channel = state.channels.find((c) => c.id === channelId);
    if (!channel) {
        return {
            ok: false,
            res: NextResponse.json(
                { error: 'Channel not found' },
                { status: 404 },
            ),
        };
    }

    return { ok: true, email: session.user.email, channelName: channel.name };
}

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string; cid: string }> },
) {
    const { id: swarmId, cid: channelId } = await params;
    const result = await authorize(swarmId, channelId);
    if (!result.ok) return result.res;

    try {
        const messages = await getChannelMessages(channelId);
        return NextResponse.json({ messages });
    } catch (error: any) {
        console.error('Failed to fetch channel messages:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string; cid: string }> },
) {
    const { id: swarmId, cid: channelId } = await params;
    const result = await authorize(swarmId, channelId);
    if (!result.ok) return result.res;

    try {
        const body = await req.json();
        if (!body.content || typeof body.content !== 'string') {
            return NextResponse.json(
                { error: 'content is required' },
                { status: 400 },
            );
        }

        await addSwarmMessageV2(
            swarmId,
            null, // from operator (user), not agent
            null,
            body.severity ?? 'info',
            body.content,
            {
                channelId,
                messageType: 'channel',
            },
        );

        return NextResponse.json({ success: true }, { status: 201 });
    } catch (error: any) {
        console.error('Failed to post channel message:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
