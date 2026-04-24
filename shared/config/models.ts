/**
 * Central Model Registry
 *
 * Single source of truth for all available AI models across the application.
 * Every UI selector, agent, and service MUST reference this list.
 */

export interface ModelOption {
  value: string;
  label: string;
}

export const AVAILABLE_MODELS: ModelOption[] = [
  { value: 'glm-5', label: 'GLM-5 (Z.ai - Flagship, 200K)' },
  { value: 'glm-5-turbo', label: 'GLM-5-Turbo (Z.ai - Agent-optimiert, 200K)' },
  { value: 'glm-4.7', label: 'GLM-4.7 (Z.ai - Standard)' },
  { value: 'glm-4.5-air', label: 'GLM-4.5-air (Z.ai - Fast)' },
  { value: 'gpt-4o', label: 'GPT-4o (Azure/Z.ai)' },
  { value: 'gpt-5.2-preview', label: 'GPT-5.2 Preview (Azure)' },
  { value: 'gpt-5.4', label: 'GPT-5.4 (Azure Foundry — Datenzone)' },
  { value: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6 (Azure Foundry)' },
  { value: 'claude-3-5-sonnet', label: 'Claude 3.5 Sonnet (Z.ai)' },
  { value: 'claude-sonnet-4.5', label: 'Claude Sonnet 4.5 (Z.ai)' },
  { value: 'claude-opus-4.5', label: 'Claude Opus 4.5 (Z.ai)' },
  { value: 'azure-openai', label: 'Azure OpenAI (Enterprise)' },
];
