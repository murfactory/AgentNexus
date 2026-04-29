import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    listSchedules,
    createSchedule,
    getFlowTemplate,
} from '@/shared/lib/db/swarm-v2-client';
import { computeNextRun, validateCron } from '@/features/swarm/lib/cron';
import type { InputValues } from '@/features/swarm/lib/types-v3';

export const runtime = 'nodejs';

/** GET /api/swarm/schedules — list all schedules owned by the current user. */
export async function GET() {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const schedules = await listSchedules(session.user.email);
        return NextResponse.json({ schedules });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error('Failed to list schedules:', message);
        return NextResponse.json({ schedules: [] });
    }
}

/** POST /api/swarm/schedules — create a new schedule. */
export async function POST(req: NextRequest) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await req.json() as {
            template_id?: string;
            name?: string;
            cron_expression?: string;
            input_values?: InputValues | null;
        };

        const templateId = body.template_id;
        const name = body.name;
        const cronExpression = body.cron_expression;
        const inputValues = body.input_values ?? null;

        if (!templateId || typeof templateId !== 'string') {
            return NextResponse.json({ error: 'template_id is required.' }, { status: 400 });
        }
        if (!name || typeof name !== 'string' || name.trim().length === 0) {
            return NextResponse.json({ error: 'name is required.' }, { status: 400 });
        }
        if (name.length > 255) {
            return NextResponse.json({ error: 'Name darf maximal 255 Zeichen lang sein.' }, { status: 400 });
        }
        if (!cronExpression || typeof cronExpression !== 'string') {
            return NextResponse.json({ error: 'cron_expression is required.' }, { status: 400 });
        }

        const cronCheck = validateCron(cronExpression);
        if (!cronCheck.ok) {
            return NextResponse.json(
                { error: `Ungültiger Cron-Ausdruck: ${cronCheck.error}` },
                { status: 400 },
            );
        }

        // Verify the template exists. We do not enforce ownership on templates
        // since system + published templates are usable by everyone.
        const tpl = await getFlowTemplate(templateId);
        if (!tpl) {
            return NextResponse.json(
                { error: `Template ${templateId} nicht gefunden.` },
                { status: 404 },
            );
        }

        const now = new Date();
        const nextRunAt = computeNextRun(cronExpression, now);

        const schedule = await createSchedule({
            userId: session.user.email,
            templateId,
            name: name.trim(),
            cronExpression,
            inputValues,
            nextRunAt,
            enabled: true,
        });

        return NextResponse.json({ schedule });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error('Failed to create schedule:', message);
        return NextResponse.json(
            { error: 'Schedule konnte nicht angelegt werden.', details: message },
            { status: 500 },
        );
    }
}
