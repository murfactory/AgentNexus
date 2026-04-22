import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import {
    getFlowTemplate,
    updateFlowTemplate,
    deleteFlowTemplate,
} from '@/shared/lib/db/swarm-v2-client';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const template = await getFlowTemplate(id);
        if (!template) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }
        if (
            !template.is_published &&
            template.user_id !== session.user.email
        ) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        return NextResponse.json({ template });
    } catch (error: any) {
        console.error('Failed to fetch flow template:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}

export async function PUT(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const existing = await getFlowTemplate(id);
        if (!existing) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }
        if (existing.user_id !== session.user.email) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const body = await req.json();
        await updateFlowTemplate(id, body);
        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('Failed to update flow template:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}

export async function DELETE(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const existing = await getFlowTemplate(id);
        if (!existing) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }
        if (existing.user_id !== session.user.email) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        await deleteFlowTemplate(id);
        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('Failed to delete flow template:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
