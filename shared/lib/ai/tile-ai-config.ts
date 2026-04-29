import {
    DEFAULT_AGENT_MODEL,
    DEFAULT_ANALYSIS_MODEL,
    DEFAULT_BC_ANALYZER_MODEL,
    DEFAULT_CHAT_MODEL,
    DEFAULT_CODE_MODEL,
    DEFAULT_LEADS_MODEL,
} from '../../config/defaults';
import { AVAILABLE_MODELS } from '../../config/models';
import { getTileAiSettings, type TileAiSettingsRow } from '../db/tile-ai-settings-client';

/**
 * Resolved tile AI configuration handed to LLM call sites. Every field has a
 * value — callers never need to handle `null` for `model` or `temperature`.
 */
export interface TileAiConfig {
    tileKey: string;
    /** Foundry deployment id. Resolved from DB → env-var → hard code default. */
    model: string;
    /**
     * `true` iff the model came from an admin-set DB row (i.e. `TileAiSettings.model`
     * was non-null and a known model). Callers that also accept a per-call model
     * (e.g. user-picked from a UI dropdown) should let admin's choice win when
     * `modelIsExplicit` — otherwise fall back to the per-call value.
     */
    modelIsExplicit: boolean;
    /** Replace tile-internal default prompt. `null` = caller uses its own default. */
    systemPrompt: string | null;
    /** Resolved sampling temperature. */
    temperature: number;
    /** Optional Azure Search index override; `null` = caller's default. */
    knowledgeIndex: string | null;
    /** Tile-specific extras parsed from `config_json`; `{}` if column was empty/invalid. */
    extras: Record<string, unknown>;
    /** Notbremse — when `false`, callers should refuse to issue an LLM call. */
    enabled: boolean;
}

interface CodeDefault {
    model: string;
    temperature: number;
}

/**
 * Per-tile code defaults. The `model` value is the resolved
 * `DEFAULT_*_MODEL` constant from `shared/config/defaults.ts`, which itself
 * already honours the `MODEL_*` env-var override before falling through to
 * the hard `BASE_CHAT_MODEL` default. So the effective resolution order seen
 * by callers is:
 *
 *     DB row  →  MODEL_* env var  →  hard code default
 *
 * No extra env-var lookup is needed here; do NOT inline the env reads.
 */
const CODE_DEFAULTS_PER_TILE: Record<string, () => CodeDefault> = {
    'dev-board':         () => ({ model: DEFAULT_BC_ANALYZER_MODEL, temperature: 0.3 }),
    'al-app-factory':    () => ({ model: DEFAULT_CODE_MODEL,        temperature: 0.2 }),
    'swarm':             () => ({ model: DEFAULT_AGENT_MODEL,       temperature: 0.7 }),
    'agents':            () => ({ model: DEFAULT_AGENT_MODEL,       temperature: 0.7 }),
    'doc-generator':     () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
    'leads':             () => ({ model: DEFAULT_LEADS_MODEL,       temperature: 0.4 }),
    'knowledge':         () => ({ model: DEFAULT_ANALYSIS_MODEL,    temperature: 0.4 }),
    'diagram-generator': () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
    'projektplaner':     () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
    'resource-planner':  () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
    'workspace':         () => ({ model: DEFAULT_CHAT_MODEL,        temperature: 0.5 }),
};

const FALLBACK: CodeDefault = { model: DEFAULT_CHAT_MODEL, temperature: 0.7 };

function parseConfigJson(raw: string | null): Record<string, unknown> {
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
}

function isKnownModel(model: string | null | undefined): model is string {
    if (!model) return false;
    return AVAILABLE_MODELS.some((m) => m.value === model);
}

/**
 * Resolve effective AI settings for a tile.
 *
 * Defensive contract: this function NEVER throws. DB outages, missing rows,
 * malformed JSON, models that have been removed from `AVAILABLE_MODELS` —
 * everything degrades to the code default with a console warning. Callers
 * can rely on getting a usable config back unconditionally.
 *
 * Caller responsibilities:
 * - Check `cfg.enabled` and refuse the call (e.g. throw `TileAiDisabledError`)
 *   if `false`.
 * - Use `cfg.systemPrompt ?? <tile-internal default>`; `null` means the admin
 *   has not overridden the prompt.
 */
export async function resolveTileAiConfig(tileKey: string): Promise<TileAiConfig> {
    const codeDefault = CODE_DEFAULTS_PER_TILE[tileKey]?.() ?? FALLBACK;

    let dbRow: TileAiSettingsRow | null = null;
    try {
        dbRow = await getTileAiSettings(tileKey);
    } catch (err) {
        console.warn(`[tile-ai] DB read for "${tileKey}" failed, using code default:`, err);
    }

    let model = codeDefault.model;
    let modelIsExplicit = false;
    if (dbRow?.model) {
        if (isKnownModel(dbRow.model)) {
            model = dbRow.model;
            modelIsExplicit = true;
        } else {
            console.warn(
                `[tile-ai] Tile "${tileKey}" has model="${dbRow.model}" in DB but it ` +
                `is not in AVAILABLE_MODELS. Falling back to code default "${codeDefault.model}".`
            );
        }
    }

    return {
        tileKey,
        model,
        modelIsExplicit,
        systemPrompt: dbRow?.system_prompt ?? null,
        temperature: dbRow?.temperature ?? codeDefault.temperature,
        knowledgeIndex: dbRow?.knowledge_index ?? null,
        extras: parseConfigJson(dbRow?.config_json ?? null),
        enabled: dbRow?.enabled ?? true,
    };
}
