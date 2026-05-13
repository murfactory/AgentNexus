import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    insertScopingProjectLicense,
    listScopingProjectLicenses,
    listLicenseCatalog,
} from '@/shared/lib/db/projektscoping-client';
import { CreateLicenseInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await ctx.params;
    const projectId = Number(id);
    if (!Number.isFinite(projectId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const parsed = CreateLicenseInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const data = parsed.data;
    let lineId: number;
    if (data.kind === 'catalog') {
        const catalog = await listLicenseCatalog();
        const cat = catalog.find(c => c.id === data.catalog_license_id);
        if (!cat) {
            return NextResponse.json({ error: 'catalog_not_found' }, { status: 400 });
        }
        lineId = await insertScopingProjectLicense(projectId, {
            catalog_license_id: data.catalog_license_id,
            custom_name: null,
            qty: data.qty,
            unit_price_override: data.unit_price_override ?? null,
            billing_cycle: cat.billing_cycle,
            comments: data.comments ?? null,
        });
    } else {
        lineId = await insertScopingProjectLicense(projectId, {
            catalog_license_id: null,
            custom_name: data.custom_name,
            qty: data.qty,
            unit_price_override: data.unit_price_override,
            billing_cycle: data.billing_cycle,
            comments: data.comments ?? null,
        });
    }

    const lines = await listScopingProjectLicenses(projectId);
    const license = lines.find(l => l.id === lineId);
    return NextResponse.json({ license });
}
