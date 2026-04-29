import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    getSchedule,
    updateSchedule,
    deleteSchedule,
} from '@/shared/lib/db/swarm-v2-client';
import { computeNextRun, validateCron } from '@/features/swarm/lib/cron';

export const runtime = 'nodejs';

/** PATCH /api/swarm/schedules/[id] — toggle enabled, edit cron, edit name. */
export async function PATCH(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
        return NextResponse.json({ error: 'id is required.' }, { status: 400 });
    }

    try {
        // Ownership check before mutation. The DB-helper also enforces this
        // via WHERE-clause but the explicit fetch lets us return 404 vs 403
        // semantics (currently both as 404 for security parity).
        const existing = await getSchedule(id);
        if (!existing || existing.user_id !== session.user.email) {
            return NextResponse.json({ error: 'Schedule nicht gefunden.' }, { status: 404 });
        }

        const body = await req.json() as {
            enabled?: boolean;
            cron_expression?: string;
            name?: string;
            // Whitelist: template_id and user_id are NOT editable.
        };

        const patch: Parameters<typeof updateSchedule>[2] = {};

        if (body.enabled !== undefined) {
            if (typeof body.enabled !== 'boolean') {
                return NextResponse.json({ error: 'enabled must be boolean.' }, { status: 400 });
            }
            patch.enabled = body.enabled;
        }

        if (body.name !== undefined) {
            if (typeof body.name !== 'string' || body.name.trim().length === 0) {
                return NextResponse.json({ error: 'name must be a non-empty string.' }, { status: 400 });
            }
            if (body.name.length > 255) {
                return NextResponse.json({ error: 'Name darf maximal 255 Zeichen lang sein.' }, { status: 400 });
            }
            patch.name = body.name.trim();
        }

        if (body.cron_expression !== undefined) {
            if (typeof body.cron_expression !== 'string') {
                return NextResponse.json({ error: 'cron_expression must be a string.' }, { status: 400 });
            }
            const cronCheck = validateCron(body.cron_expression);
            if (!cronCheck.ok) {
                return NextResponse.json(
                    { error: `Ungültiger Cron-Ausdruck: ${cronCheck.error}` },
                    { status: 400 },
                );
            }
            patch.cronExpression = body.cron_expression;
            // Re-compute next_run_at from the new expression.
            patch.nextRunAt = computeNextRun(body.cron_expression, new Date());
        }

        if (Object.keys(patch).length === 0) {
            return NextResponse.json({ error: 'Keine Änderungen.' }, { status: 400 });
        }

        await updateSchedule(id, session.user.email, patch);
        const updated = await getSchedule(id);
        return NextResponse.json({ schedule: updated });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error('Failed to update schedule:', message);
        return NextResponse.json(
            { error: 'Schedule konnte nicht aktualisiert werden.', details: message },
            { status: 500 },
        );
    }
}

/** DELETE /api/swarm/schedules/[id] — hard-delete. */
export async function DELETE(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
        return NextResponse.json({ error: 'id is required.' }, { status: 400 });
    }

    try {
        await deleteSchedule(id, session.user.email);
        return NextResponse.json({ success: true });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error('Failed to delete schedule:', message);
        return NextResponse.json(
            { error: 'Schedule konnte nicht gelöscht werden.', details: message },
            { status: 500 },
        );
    }
}
