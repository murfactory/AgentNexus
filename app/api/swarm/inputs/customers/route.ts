import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { listCustomers } from '@/shared/lib/db/customers-client';
import { getPool } from '@/shared/lib/db/sql-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // belt+braces — never cache picker results

/**
 * GET /api/swarm/inputs/customers
 * Bypass route for the Swarm Customer-Picker. Auth is gated on the Swarm
 * tile only — a Swarm user without Knowledge-Hub access can still pick a
 * customer, since customer name + slug are not sensitive in our context.
 *
 * Returns minimal shape: { customers: [{ id, slug, name, color }] }.
 */
export async function GET() {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        // Diagnostic raw count to distinguish "DB really empty" from
        // "listCustomers helper applies an unexpected filter".
        const pool = await getPool();
        const countResult = await pool
            .request()
            .query<{ total: number }>('SELECT COUNT(*) AS total FROM Customers');
        const totalRows = countResult.recordset?.[0]?.total ?? -1;

        const rows = await listCustomers('all');
        const customers = rows.map((c) => ({
            id: c.id,
            slug: c.slug,
            name: c.name,
            color: c.color,
        }));
        return NextResponse.json({
            customers,
            _debug: {
                listLen: customers.length,
                totalRows,
                user: session.user.email,
            },
        });
    } catch (error: any) {
        console.error('Failed to list customers for swarm picker:', error?.message);
        // Surface the message so the picker UI can show why the list is empty
        // instead of a silent "Keine Einträge verfügbar."
        return NextResponse.json({ customers: [], error: error?.message ?? 'Unknown error' });
    }
}
