/**
 * Central Defaults Configuration
 *
 * Single source of truth for all default values across the application.
 * Every service, agent, and route MUST use these defaults instead of hardcoding values.
 *
 * Environment variables override these defaults where applicable.
 * The Settings UI writes to .env.local which feeds process.env.
 */

// ── Default Models ────────────────────────────────────────────────
// Modell-Strategie: pro "Schnittstelle" (Feature/Use-Case) gibt es eine
// eigene Override-Env-Var. Wenn nicht gesetzt, fällt es auf den globalen
// Chat-Default zurück — und der wiederum auf die im Foundry deployte
// `gpt-5.4-1`-Deployment in `solution-nexus-foundry-resource`.
//
// So kann ein Admin im App Service entweder *alles* zentral umstellen
// (AZURE_OPENAI_CHAT_DEPLOYMENT) oder *eine* Schnittstelle gezielt auf
// ein anderes Modell legen (z.B. MODEL_BC_ANALYZER=claude-sonnet-4-7),
// sobald das in der `AVAILABLE_MODELS`-Registry verfügbar ist.

/** Globaler Default — landet auf gpt-5.4-1 in Foundry, sofern kein Override gesetzt. */
const BASE_CHAT_MODEL = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || 'gpt-5.4-1';

/** Default model for general chat / RAG responses */
export const DEFAULT_CHAT_MODEL = process.env.MODEL_CHAT || BASE_CHAT_MODEL;

/** Default model for embeddings (eigene Variable, da Embedding-Modelle separat sind) */
export const DEFAULT_EMBEDDING_MODEL = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || 'text-embedding-3-large';

/** Default model for deep analysis (knowledge base, customer profiles) */
export const DEFAULT_ANALYSIS_MODEL = process.env.MODEL_ANALYSIS || BASE_CHAT_MODEL;

/** Default model for agents (LangGraph, Swarm, Debug, etc.).
 *  Backward-compat: AGENT_DEFAULT_MODEL bleibt als Override lesbar, weil
 *  Settings-UI und agent-config-context.tsx weiterhin auf diesen Key schreiben. */
export const DEFAULT_AGENT_MODEL = process.env.MODEL_AGENT || process.env.AGENT_DEFAULT_MODEL || BASE_CHAT_MODEL;

/** Default model for intent classification (fast, deterministic — perfect für gpt-5.4-mini) */
export const DEFAULT_INTENT_MODEL = process.env.MODEL_INTENT || BASE_CHAT_MODEL;

/** Default model for BC task analysis (Dev Board) — Vision-fähig nötig */
export const DEFAULT_BC_ANALYZER_MODEL = process.env.MODEL_BC_ANALYZER || BASE_CHAT_MODEL;

/** Default model for AL App Factory (Code-Generation) */
export const DEFAULT_CODE_MODEL = process.env.MODEL_CODE || BASE_CHAT_MODEL;

/** Default model for Leads / Sales CRM (enrichment + deep research) */
export const DEFAULT_LEADS_MODEL = process.env.MODEL_LEADS || BASE_CHAT_MODEL;

/** Default model for meeting-transcript summarisation (high-volume, cost-sensitive — gpt-5.4-mini ideal) */
export const DEFAULT_TRANSCRIPT_SUMMARY_MODEL = process.env.MODEL_TRANSCRIPT_SUMMARY || BASE_CHAT_MODEL;

/** Default model for release-notification summaries (one short user-facing blurb per PR — cheap/fast preferred) */
export const DEFAULT_RELEASE_SUMMARY_MODEL = process.env.MODEL_RELEASE_SUMMARY || BASE_CHAT_MODEL;

// ── Feature-Routed Model Resolver ─────────────────────────────────
// One entry point for every server-side caller: pick a feature bucket,
// get back the model deployment that an admin can re-route via env var
// without touching code. Keeps consumers from hardcoding deployment names
// and means switching a workload to a different Foundry deployment
// (e.g. a future claude-sonnet-4-7 on Foundry) is a single env-var change.

export type ModelFeature =
    | 'chat'         // RAG/chat, diagram-generator, doc-generator, AL-app-factory chat
    | 'agent'        // LangGraph agents, Swarm coordinator/worker, debug-agent
    | 'intent'       // fast classification, deterministic decisions
    | 'analysis'     // knowledge base, customer profile, deep insights
    | 'code'         // code generation (AL App Factory)
    | 'bcAnalyzer'   // BC task analysis (Dev Board) — vision-fähig
    | 'leads'        // sales-CRM enrichment + deep research
    | 'transcriptSummary' // meeting-transcript summarisation — cheap/fast preferred
    | 'releaseSummary';   // PR → user-facing release blurb for the bell

export function getModelFor(feature: ModelFeature): string {
    switch (feature) {
        case 'chat':              return DEFAULT_CHAT_MODEL;
        case 'agent':             return DEFAULT_AGENT_MODEL;
        case 'intent':            return DEFAULT_INTENT_MODEL;
        case 'analysis':          return DEFAULT_ANALYSIS_MODEL;
        case 'code':              return DEFAULT_CODE_MODEL;
        case 'bcAnalyzer':        return DEFAULT_BC_ANALYZER_MODEL;
        case 'leads':             return DEFAULT_LEADS_MODEL;
        case 'transcriptSummary': return DEFAULT_TRANSCRIPT_SUMMARY_MODEL;
        case 'releaseSummary':    return DEFAULT_RELEASE_SUMMARY_MODEL;
    }
}

// ── Default Temperatures ──────────────────────────────────────────

/** Temperature for intent classification (deterministic) */
export const TEMPERATURE_INTENT = 0;

/** Temperature for debug/analysis (low for precision) */
export const TEMPERATURE_DEBUG = 0.1;

/** Temperature for search optimization */
export const TEMPERATURE_SEARCH = 0.2;

/** Temperature for general agent work */
export const TEMPERATURE_AGENT = 0.7;

// ── Default Token Limits ──────────────────────────────────────────

/** Daily token quota */
export const MAX_DAILY_TOKENS = parseInt(process.env.MAX_DAILY_TOKENS || '100000');

// ── API Versions ──────────────────────────────────────────────────

/** Azure OpenAI API version for chat (gpt-5.4 needs 2024-12-01 or newer) */
export const AZURE_OPENAI_API_VERSION = process.env.AZURE_OPENAI_API_VERSION || '2024-12-01-preview';

/** Azure OpenAI API version for embeddings */
export const AZURE_OPENAI_EMBEDDING_API_VERSION = '2023-05-15';

/** Azure DevOps API version */
export const ADO_API_VERSION = '7.1';

// ── Agent Limits ──────────────────────────────────────────────────

/** Max iterations for LangGraph agent loops */
export const MAX_AGENT_ITERATIONS = 10;
