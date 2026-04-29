import { NextResponse } from 'next/server';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { getAllTileAiSettings } from '@/shared/lib/db/tile-ai-settings-client';
import { KNOWN_TILES } from '@/shared/config/tiles';

export const runtime = 'nodejs';

/**
 * GET /api/admin/tile-ai-settings
 *
 * Returns the merged list of every known tile and its current AI configuration
 * (or `null` for tiles that have no row yet, meaning "code default applies").
 */
export async function GET() {
    const denied = await requireAdmin();
    if (denied) return denied;

    const rows = await getAllTileAiSettings();
    const byKey = new Map(rows.map((r) => [r.tile_key, r]));

    const items = KNOWN_TILES.map((tile) => ({
        ...tile,
        settings: byKey.get(tile.key) ?? null,
    }));

    return NextResponse.json({ items });
}
