import { NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { listLicenseCatalog } from '@/shared/lib/db/projektscoping-client';

export async function GET() {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const licenses = await listLicenseCatalog();
    return NextResponse.json({ licenses });
}
