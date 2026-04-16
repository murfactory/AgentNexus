import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardConfig, upsertDevBoardConfig } from "@/shared/lib/db/dev-board-client";
import { encryptSecret, maskSecret, isEncrypted } from "@/shared/lib/crypto/secret-encryption";

export const runtime = "nodejs";

/**
 * Prepare config for client: replace encrypted PATs with masked placeholder
 * so secrets never leak to the browser. Client sees "***encrypted***" and
 * must explicitly set a new value to change the PAT.
 */
function maskConfigForClient(config: any): any {
    if (!config?.project_repo_map) return config;
    const masked: Record<string, any> = {};
    for (const [proj, repo] of Object.entries<any>(config.project_repo_map)) {
        masked[proj] = {
            ...repo,
            patSecret: repo.patSecret ? (isEncrypted(repo.patSecret) ? '***encrypted***' : maskSecret(repo.patSecret)) : '',
        };
    }
    return { ...config, project_repo_map: masked };
}

/**
 * Prepare incoming config for DB: encrypt any new PAT values. If the client
 * sends back "***encrypted***" we keep the existing DB value (user didn't change).
 */
function encryptIncomingSecrets(newConfig: any, existingConfig: any): any {
    if (!newConfig?.project_repo_map) return newConfig;
    const result: Record<string, any> = {};
    for (const [proj, repo] of Object.entries<any>(newConfig.project_repo_map)) {
        const existingRepo = existingConfig?.project_repo_map?.[proj];
        let patSecret = repo.patSecret;
        if (!patSecret) {
            patSecret = '';
        } else if (patSecret === '***encrypted***') {
            // unchanged — keep existing encrypted value
            patSecret = existingRepo?.patSecret || '';
        } else if (!isEncrypted(patSecret)) {
            // fresh user input — encrypt
            patSecret = encryptSecret(patSecret);
        }
        result[proj] = { ...repo, patSecret };
    }
    return { ...newConfig, project_repo_map: result };
}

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
        // Mask encrypted PATs before returning to client
        return NextResponse.json({ config: maskConfigForClient(config || DEFAULT_CONFIG) });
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
        // Encrypt new PAT values before storing (keep existing if unchanged)
        const existingConfig = await getDevBoardConfig(session.user.email).catch(() => null);
        const sanitized = encryptIncomingSecrets(body, existingConfig);
        const config = await upsertDevBoardConfig(session.user.email, sanitized);
        return NextResponse.json({ config: maskConfigForClient(config) });
    } catch (error: any) {
        console.error("Failed to update dev board config:", error?.message);
        return NextResponse.json({
            error: "Konfiguration konnte nicht gespeichert werden. Wurde die DB-Migration 006_dev_board.sql ausgeführt?",
            details: error?.message,
        }, { status: 500 });
    }
}
