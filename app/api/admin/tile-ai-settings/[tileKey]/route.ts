import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { isKnownTileKey } from '@/shared/lib/tiles/tile-registry';
import { AVAILABLE_MODELS } from '@/shared/config/models';
import {
    deleteTileAiSettings,
    getTileAiSettings,
    upsertTileAiSettings,
} from '@/shared/lib/db/tile-ai-settings-client';

export const runtime = 'nodejs';

interface PutBody {
    model: string | null;
    system_prompt: string | null;
    temperature: number | null;
    knowledge_index: string | null;
    config_json: string | null;
    enabled: boolean;
}

const MAX_PROMPT_LEN = 50_000;
const TEMP_MIN = 0;
const TEMP_MAX = 1.5;

function bad(field: string, reason: string) {
    return NextResponse.json({ error: `${field}: ${reason}` }, { status: 400 });
}

function validateBody(body: unknown): PutBody | NextResponse {
    if (!body || typeof body !== 'object') {
        return bad('body', 'must be an object');
    }
    const b = body as Record<string, unknown>;

    const model = b.model;
    if (model !== null && typeof model !== 'string') {
        return bad('model', 'must be string or null');
    }
    if (model !== null && !AVAILABLE_MODELS.some((m) => m.value === model)) {
        return bad('model', `not in AVAILABLE_MODELS (${AVAILABLE_MODELS.map((m) => m.value).join(', ')})`);
    }

    const systemPrompt = b.system_prompt;
    if (systemPrompt !== null && typeof systemPrompt !== 'string') {
        return bad('system_prompt', 'must be string or null');
    }
    if (typeof systemPrompt === 'string' && systemPrompt.length > MAX_PROMPT_LEN) {
        return bad('system_prompt', `exceeds ${MAX_PROMPT_LEN} chars`);
    }

    const temperature = b.temperature;
    if (temperature !== null && typeof temperature !== 'number') {
        return bad('temperature', 'must be number or null');
    }
    if (typeof temperature === 'number' && (!Number.isFinite(temperature) || temperature < TEMP_MIN || temperature > TEMP_MAX)) {
        return bad('temperature', `must be a finite number in [${TEMP_MIN}, ${TEMP_MAX}]`);
    }

    const knowledgeIndex = b.knowledge_index;
    if (knowledgeIndex !== null && typeof knowledgeIndex !== 'string') {
        return bad('knowledge_index', 'must be string or null');
    }
    if (typeof knowledgeIndex === 'string' && knowledgeIndex.length > 120) {
        return bad('knowledge_index', 'exceeds 120 chars');
    }

    const configJson = b.config_json;
    if (configJson !== null && typeof configJson !== 'string') {
        return bad('config_json', 'must be JSON string or null');
    }
    if (typeof configJson === 'string') {
        try {
            JSON.parse(configJson);
        } catch {
            return bad('config_json', 'must be valid JSON');
        }
    }

    const enabled = b.enabled;
    if (typeof enabled !== 'boolean') {
        return bad('enabled', 'must be boolean');
    }

    return {
        model: (model as string | null) ?? null,
        system_prompt: (systemPrompt as string | null) ?? null,
        temperature: (temperature as number | null) ?? null,
        knowledge_index: (knowledgeIndex as string | null) ?? null,
        config_json: (configJson as string | null) ?? null,
        enabled,
    };
}

interface RouteContext {
    params: Promise<{ tileKey: string }>;
}

export async function GET(_req: NextRequest, ctx: RouteContext) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const { tileKey } = await ctx.params;
    if (!isKnownTileKey(tileKey)) {
        return NextResponse.json({ error: 'Unknown tile key' }, { status: 404 });
    }

    const row = await getTileAiSettings(tileKey);
    return NextResponse.json({ settings: row });
}

export async function PUT(req: NextRequest, ctx: RouteContext) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const { tileKey } = await ctx.params;
    if (!isKnownTileKey(tileKey)) {
        return NextResponse.json({ error: 'Unknown tile key' }, { status: 404 });
    }

    const raw = await req.json().catch(() => null);
    const validated = validateBody(raw);
    if (validated instanceof NextResponse) return validated;

    const session = await auth();
    const updatedBy = session?.user?.email ?? 'unknown';

    await upsertTileAiSettings({
        tile_key: tileKey,
        model: validated.model,
        system_prompt: validated.system_prompt,
        temperature: validated.temperature,
        knowledge_index: validated.knowledge_index,
        config_json: validated.config_json,
        enabled: validated.enabled,
        updated_by: updatedBy,
    });

    console.log('[tile-ai-settings] upsert', {
        tile_key: tileKey,
        updated_by: updatedBy,
        model: validated.model,
        enabled: validated.enabled,
        has_prompt: validated.system_prompt !== null,
        temperature: validated.temperature,
        knowledge_index: validated.knowledge_index,
    });

    const row = await getTileAiSettings(tileKey);
    return NextResponse.json({ settings: row });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const { tileKey } = await ctx.params;
    if (!isKnownTileKey(tileKey)) {
        return NextResponse.json({ error: 'Unknown tile key' }, { status: 404 });
    }

    const session = await auth();
    const updatedBy = session?.user?.email ?? 'unknown';

    await deleteTileAiSettings(tileKey);
    console.log('[tile-ai-settings] reset', { tile_key: tileKey, updated_by: updatedBy });

    return NextResponse.json({ settings: null });
}
