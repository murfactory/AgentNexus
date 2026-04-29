import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { listCustomers } from '@/shared/lib/db/customers-client';

export const runtime = 'nodejs';

/**
 * GET /api/swarm/inputs/knowledge-hubs
 * Bypass route for the Swarm Knowledge-Hub-Picker. Shared knowledge-hubs are
 * stored in the Customers table with `is_shared = 1` (see Kunden-Hub V1
 * design). Gated on Swarm tile access only.
 *
 * Returns minimal shape: { hubs: [{ id, slug, name }] }.
 */
export async function GET() {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const rows = await listCustomers('shared');
        const hubs = rows.map((c) => ({
            id: c.id,
            slug: c.slug,
            name: c.name,
        }));
        return NextResponse.json({ hubs });
    } catch (error: any) {
        console.error('Failed to list knowledge hubs for swarm picker:', error?.message);
        return NextResponse.json({ hubs: [], error: error?.message ?? 'Unknown error' });
    }
}
