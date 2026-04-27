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
