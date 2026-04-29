import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { getCostOverview } from "@/features/azure-costs/lib/cost-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
    const denied = await requireAdmin();
    if (denied) return denied;

    try {
        const overview = await getCostOverview(null, false);
        return NextResponse.json(overview);
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Failed to load Azure costs" },
            { status: 500 }
        );
    }
}

export async function POST() {
    const denied = await requireAdmin();
    if (denied) return denied;

    const session = await auth();
    const triggeredBy = session?.user?.email ?? null;

    try {
        const overview = await getCostOverview(triggeredBy, true);
        return NextResponse.json(overview);
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Refresh failed" },
            { status: 500 }
        );
    }
}
