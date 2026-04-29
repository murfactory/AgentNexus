import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { isKnownTileKey } from "@/shared/lib/tiles/tile-registry";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";

export const runtime = "nodejs";

interface RouteContext {
    params: Promise<{ tileKey: string }>;
}

/**
 * GET /api/tile-ai/[tileKey]/effective
 *
 * Returns the resolved (post-fallback) tile-AI config for any authenticated
 * user. Read-only. Used by client UIs (e.g. AgentConfigContext, model pickers)
 * that need to honour admin-set values without exposing the raw DB row or the
 * admin-only /api/admin/tile-ai-settings.
 *
 * For tile keys that historically lived in `/api/settings` env-vars (AL App
 * Factory's TEMPLATE/CONTEXT/SKILLS), this endpoint also serves backward-compat
 * fallbacks from `process.env.AGENT_DEFAULT_*` so existing App Service
 * configurations keep working until an admin migrates them into the DB.
 */
export async function GET(_req: NextRequest, ctx: RouteContext) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { tileKey } = await ctx.params;
    if (!isKnownTileKey(tileKey)) {
        return NextResponse.json({ error: "Unknown tile key" }, { status: 404 });
    }

    const cfg = await resolveTileAiConfig(tileKey);

    // Backward-compat: AL App Factory historically read three env-vars from
    // /api/settings. After the migration into config_json, fall back to env-vars
    // if the DB hasn't been populated yet. Admin-set DB values always win.
    let extras = cfg.extras;
    if (tileKey === "al-app-factory") {
        // Spread admin-set extras first, then fill any missing fields from
        // the legacy AGENT_DEFAULT_* env-vars. `||` (not `??`) so that an
        // empty-string env-var is treated as "unset" — admin "" stays as "",
        // missing env-var becomes "".
        extras = {
            ...extras,
            template: extras.template || process.env.AGENT_DEFAULT_TEMPLATE || "",
            context: extras.context || process.env.AGENT_DEFAULT_CONTEXT || "",
            skills: extras.skills || process.env.AGENT_DEFAULT_SKILLS || "",
        };
    }

    return NextResponse.json({
        tileKey: cfg.tileKey,
        model: cfg.model,
        modelIsExplicit: cfg.modelIsExplicit,
        enabled: cfg.enabled,
        knowledgeIndex: cfg.knowledgeIndex,
        extras,
    });
}
