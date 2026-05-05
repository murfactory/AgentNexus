import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getAgentSkills, createAgentSkill } from '@/shared/lib/db/swarm-v2-client';

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const skills = await getAgentSkills(session.user.email);
        return NextResponse.json({ skills });
    } catch (error: any) {
        console.error('Failed to fetch agent skills:', error?.message);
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

        if (!body.name || !body.prompt_snippet) {
            return NextResponse.json(
                { error: 'name and prompt_snippet are required' },
                { status: 400 }
            );
        }

        const skill = await createAgentSkill({
            user_id: session.user.email,
            name: body.name,
            description: body.description ?? null,
            category: body.category ?? null,
            prompt_snippet: body.prompt_snippet,
            additional_tool_ids: body.additional_tool_ids ?? [],
            additional_mcp_ids: body.additional_mcp_ids ?? [],
            default_attachments: body.default_attachments ?? [],
            compatible_role_ids: body.compatible_role_ids ?? null,
            is_published: body.is_published ?? false,
            created_by: session.user.email,
        });

        return NextResponse.json({ skill }, { status: 201 });
    } catch (error: any) {
        console.error('Failed to create agent skill:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
