import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getFlowTemplates, createFlowTemplate } from '@/shared/lib/db/swarm-v2-client';

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const templates = await getFlowTemplates(session.user.email);
        return NextResponse.json({ templates });
    } catch (error: any) {
        console.error('Failed to fetch flow templates:', error?.message);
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

        if (!body.name || !body.flow_graph) {
            return NextResponse.json(
                { error: 'name and flow_graph are required' },
                { status: 400 },
            );
        }

        const template = await createFlowTemplate({
            user_id: session.user.email,
            name: body.name,
            description: body.description ?? null,
            flow_graph: body.flow_graph,
            default_settings: body.default_settings ?? {
                effort_level: 'standard',
                max_spawnable_agents: 10,
                max_iterations: 5,
            },
            is_published: body.is_published ?? false,
            created_by: session.user.email,
        });

        return NextResponse.json({ template }, { status: 201 });
    } catch (error: any) {
        console.error('Failed to create flow template:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
