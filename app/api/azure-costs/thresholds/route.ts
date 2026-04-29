import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { getThresholds, updateThresholds } from "@/features/azure-costs/lib/thresholds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
    const denied = await requireAdmin();
    if (denied) return denied;

    try {
        const t = await getThresholds();
        return NextResponse.json(t);
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Failed to load thresholds" },
            { status: 500 }
        );
    }
}

export async function PUT(req: NextRequest) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const session = await auth();
    const updatedBy = session?.user?.email || "unknown";

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const eurLimit =
        body.eurLimit === null || body.eurLimit === undefined || body.eurLimit === ""
            ? null
            : Number(body.eurLimit);
    const deltaPct =
        body.deltaPct === null || body.deltaPct === undefined || body.deltaPct === ""
            ? null
            : Number(body.deltaPct);

    if (eurLimit !== null && (!Number.isFinite(eurLimit) || eurLimit < 0)) {
        return NextResponse.json({ error: "eurLimit must be a non-negative number" }, { status: 400 });
    }
    if (deltaPct !== null && (!Number.isFinite(deltaPct) || deltaPct < 0)) {
        return NextResponse.json({ error: "deltaPct must be a non-negative number" }, { status: 400 });
    }

    try {
        const updated = await updateThresholds(
            {
                eurLimit,
                eurEnabled: !!body.eurEnabled,
                deltaPct,
                deltaEnabled: !!body.deltaEnabled,
            },
            updatedBy
        );
        return NextResponse.json(updated);
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || "Failed to update thresholds" },
            { status: 500 }
        );
    }
}
