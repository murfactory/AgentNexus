import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    getChannels,
    createChannel,
    getSwarmFullStateV2,
} from '@/shared/lib/db/swarm-v2-client';

async function authorize(
    swarmId: string,
): Promise<{ ok: true; email: string } | { ok: false; res: NextResponse }> {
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

    return { ok: true, email: session.user.email };
}

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id: swarmId } = await params;
    const auth = await authorize(swarmId);
    if (!auth.ok) return auth.res;

    try {
        const channels = await getChannels(swarmId);
        return NextResponse.json({ channels });
    } catch (error: any) {
        console.error('Failed to fetch channels:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const { id: swarmId } = await params;
    const auth = await authorize(swarmId);
    if (!auth.ok) return auth.res;

    try {
        const body = await req.json();
        if (!body.name || typeof body.name !== 'string') {
            return NextResponse.json(
                { error: 'name is required' },
                { status: 400 },
            );
        }

        const channel = await createChannel(
            swarmId,
            body.name.trim(),
            body.description ?? null,
            null, // User-created channel, no agent owner
        );

        return NextResponse.json({ channel }, { status: 201 });
    } catch (error: any) {
        console.error('Failed to create channel:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
