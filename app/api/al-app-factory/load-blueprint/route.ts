import { NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { loadBlueprintFromRepo } from "@/features/al-app-factory/lib/blueprint-loader";

export const runtime = "nodejs";

export async function GET(req: Request) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const owner = searchParams.get("owner");
    const repo = searchParams.get("repo");
    if (!owner || !repo) {
        return NextResponse.json({ success: false, error: "owner and repo query params required" }, { status: 400 });
    }

    try {
        const bp = await loadBlueprintFromRepo(owner, repo);
        if (!bp) return NextResponse.json({ success: false, error: "Blueprint nicht gefunden" }, { status: 404 });
        return NextResponse.json({ success: true, data: bp });
    } catch (e: any) {
        return NextResponse.json({ success: false, error: e.message }, { status: 500 });
    }
}
