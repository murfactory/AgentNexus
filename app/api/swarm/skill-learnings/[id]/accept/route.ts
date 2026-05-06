import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { acceptSkillVersion, getSkillVersionOwner } from '@/shared/lib/db/swarm-v3-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/swarm/skill-learnings/[id]/accept
 *
 * Promote a `proposed` skill-version to `active`. Optional body:
 *   { editedSnippet?: string }
 * — Edit-and-Accept flow: the caller submits a user-edited snippet that
 *   is written into the SkillVersion before status flips to `active`.
 *
 * Ownership-check: the parent skill must be owned by the current user.
 */
export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const owner = await getSkillVersionOwner(id);
        if (owner === null) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }
        if (owner !== session.user.email) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        let editedSnippet: string | undefined;
        try {
            const body = await req.json();
            if (body && typeof body.editedSnippet === 'string' && body.editedSnippet.length > 0) {
                editedSnippet = body.editedSnippet;
            }
        } catch {
            // Empty / non-JSON body is allowed — straight accept w/o edit.
        }

        const result = await acceptSkillVersion(id, session.user.email, editedSnippet);
        if (!result) {
            return NextResponse.json(
                { error: 'Version not in proposed state or not found' },
                { status: 409 },
            );
        }
        return NextResponse.json({ version: result });
    } catch (error: any) {
        console.error('Failed to accept skill version:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
