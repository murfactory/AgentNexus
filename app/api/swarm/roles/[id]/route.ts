import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getAgentRole, updateAgentRole, deleteAgentRole } from '@/shared/lib/db/swarm-v2-client';

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const role = await getAgentRole(id);
        if (!role) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }
        return NextResponse.json({ role });
    } catch (error: any) {
        console.error('Failed to fetch agent role:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}

export async function PUT(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const body = await req.json();
        await updateAgentRole(id, body);
        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('Failed to update agent role:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}

export async function DELETE(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        await deleteAgentRole(id);
        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('Failed to delete agent role:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
