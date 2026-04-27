/**
 * Central Model Registry
 *
 * Single source of truth for all available AI models across the application.
 * Every UI selector, agent, and service MUST reference this list.
 *
 * All entries point to deployments in `solution-nexus-foundry-resource`
 * (West Europe, Data Zone Standard EUR). Endpoint + Key resolve via
 * AZURE_OPENAI_ENDPOINT / AZURE_OPENAI_API_KEY.
 */

export interface ModelOption {
  value: string;
  label: string;
}

export const AVAILABLE_MODELS: ModelOption[] = [
  { value: 'gpt-5.4-1', label: 'GPT-5.4 (Azure Foundry, Datenzone EUR)' },
  { value: 'gpt-5.4-mini', label: 'GPT-5.4-mini (Azure Foundry, schnell/günstig)' },
];

/**
 * Client-safe default model id. `DEFAULT_CHAT_MODEL` from `shared/config/defaults.ts`
 * reads `process.env`, which is empty in the browser bundle — components that
 * need an initial model value (Zustand stores, useState seeds) use this instead.
 *
 * Legacy values like "azure-openai" can still be present in the DB or in cached
 * Zustand snapshots; consumers should normalize anything not in `AVAILABLE_MODELS`
 * down to this default before sending to the API.
 */
export const CLIENT_DEFAULT_MODEL = AVAILABLE_MODELS[0].value;

/**
 * Legacy modelId that pre-dates the Foundry consolidation (PR #143).
 * Old DB rows and stale store snapshots may still carry it; treat as
 * "use whatever the server default is".
 */
export const LEGACY_MODEL_ID = 'azure-openai';
