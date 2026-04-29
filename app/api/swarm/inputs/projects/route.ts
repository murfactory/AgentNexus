import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { listProjects } from '@/features/projektplaner/lib/db/projects-repo';

export const runtime = 'nodejs';

/**
 * GET /api/swarm/inputs/projects
 * Bypass route for the Swarm Project-Picker. Returns the canonical list of
 * Projektplaner projects, gated on Swarm tile access only.
 *
 * Returns minimal shape: { projects: [{ id, name, customer_name, color }] }.
 */
export async function GET() {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const rows = await listProjects();
        const projects = rows.map((p) => ({
            id: p.id,
            name: p.name,
            customer_name: p.customer_name,
            color: p.color,
        }));
        return NextResponse.json({ projects });
    } catch (error: any) {
        console.error('Failed to list projects for swarm picker:', error?.message);
        return NextResponse.json({ projects: [], error: error?.message ?? 'Unknown error' });
    }
}
