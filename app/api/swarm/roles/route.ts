import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getAgentRoles, createAgentRole } from '@/shared/lib/db/swarm-v2-client';

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const roles = await getAgentRoles(session.user.email);
        return NextResponse.json({ roles });
    } catch (error: any) {
        console.error('Failed to fetch agent roles:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await req.json();

        if (!body.name || !body.system_prompt) {
            return NextResponse.json(
                { error: 'name and system_prompt are required' },
                { status: 400 }
            );
        }

        const role = await createAgentRole({
            user_id: session.user.email,
            name: body.name,
            description: body.description ?? null,
            system_prompt: body.system_prompt,
            tool_ids: body.tool_ids ?? [],
            mcp_connection_ids: body.mcp_connection_ids ?? [],
            icon_url: body.icon_url ?? null,
            icon_emoji: body.icon_emoji ?? null,
            color: body.color ?? 'slate',
            gradient: body.gradient ?? 'from-slate-600 to-slate-600',
            permissions: body.permissions ?? {
                can_spawn_agents: false,
                can_adjust_effort: false,
                can_create_channels: false,
                can_reset_context: false,
            },
            is_system: false,
            is_published: body.is_published ?? false,
            created_by: session.user.email,
        });

        return NextResponse.json({ role }, { status: 201 });
    } catch (error: any) {
        console.error('Failed to create agent role:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
