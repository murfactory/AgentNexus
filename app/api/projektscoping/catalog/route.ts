import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { getCatalogTree } from '@/shared/lib/db/projektscoping-client';

export async function GET(req: NextRequest) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const region = req.nextUrl.searchParams.get('region');
    if (region !== 'US' && region !== 'DE') {
        return NextResponse.json({ error: 'region must be US or DE' }, { status: 400 });
    }
    const includeInactive = req.nextUrl.searchParams.get('includeInactive') === 'true';
    const includeAllRegions = req.nextUrl.searchParams.get('includeAllRegions') === 'true';
    const tree = await getCatalogTree(region, includeInactive, includeAllRegions);
    return NextResponse.json(tree);
}
