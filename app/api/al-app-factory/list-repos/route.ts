import { NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listFactoryRepos } from "@/features/al-app-factory/lib/repo-source";

export const runtime = "nodejs";

export async function GET() {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    try {
        const repos = await listFactoryRepos();
        return NextResponse.json({ success: true, data: repos });
    } catch (e: any) {
        return NextResponse.json({ success: false, error: e.message }, { status: 500 });
    }
}
