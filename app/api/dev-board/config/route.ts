import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardConfig, upsertDevBoardConfig } from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

const DEFAULT_CONFIG = {
    watched_projects: [],
    watched_work_item_types: [],
    project_repo_map: {},
    cron_enabled: false,
    cron_interval_min: 15,
    auto_analyze: true,
    auto_start: false,
    default_reviewer: null,
};

export async function GET() {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const config = await getDevBoardConfig(session.user.email);
        return NextResponse.json({ config: config || DEFAULT_CONFIG });
    } catch (error: any) {
        // Table might not exist yet (migration not run) — return defaults
        console.error("Failed to fetch dev board config:", error?.message);
        return NextResponse.json({ config: DEFAULT_CONFIG });
    }
}

export async function PUT(req: NextRequest) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const body = await req.json();
        const config = await upsertDevBoardConfig(session.user.email, body);
        return NextResponse.json({ config });
    } catch (error: any) {
        console.error("Failed to update dev board config:", error?.message);
        return NextResponse.json({
            error: "Konfiguration konnte nicht gespeichert werden. Wurde die DB-Migration 006_dev_board.sql ausgeführt?",
            details: error?.message,
        }, { status: 500 });
    }
}
