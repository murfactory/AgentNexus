import { createAzure } from '@ai-sdk/azure';
import { generateText, stepCountIs, type ToolSet, type StepResult } from 'ai';
import { AVAILABLE_MODELS } from '@/shared/config/models';
import { DEFAULT_CHAT_MODEL, AZURE_OPENAI_API_VERSION } from '@/shared/config/defaults';

/**
 * AI Model Configuration Interface
 */
export interface AIModelConfig {
  provider: 'azure';
  model: string;
  apiKey: string;
  endpoint?: string;
  deployment?: string;
}

/**
 * Content block for multimodal messages. Text is always allowed; image blocks
 * carry base64-encoded bytes plus a MIME type so the Azure provider can
 * render them via the Vercel AI SDK.
 */
export type AIContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mediaType: string; data: string /* base64 */ };

/**
 * Message type for AI communication. `content` may be a plain string (most
 * existing callers) or an array of content blocks for multimodal prompts
 * (vision input).
 */
export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | AIContentBlock[];
}

/**
 * Build the Azure Foundry model binding for a given deployment name.
 * Resolves endpoint / key / api-version from the standard AZURE_OPENAI_*
 * environment variables, which point to `solution-nexus-foundry-resource`
 * in production (West Europe, Data Zone Standard EUR).
 *
 * Why this is more verbose than `azure(deployment)`:
 * - `@ai-sdk/azure@3.x` defaults to the *Responses* API at `/openai/v1/...`,
 *   which gpt-5.4 on Foundry rejects with "API version not supported".
 * - Setting `useDeploymentBasedUrls: true` + calling `azure.chat(deployment)`
 *   produces the legacy URL `{endpoint}/openai/deployments/{name}/chat/completions?api-version=...`,
 *   which is what gpt-5.4 actually accepts (same path the bare `openai`
 *   SDK uses, e.g. in app/api/chat/route.ts where it works fine).
 * - `baseURL` is set explicitly because the default uses `*.openai.azure.com`,
 *   while our resource is `*.cognitiveservices.azure.com` — both are
 *   technically the same Foundry resource but the SDK only knows the former.
 */
function buildAzureModel(deployment: string) {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  if (!endpoint || !apiKey) {
    throw new Error('AZURE_OPENAI_ENDPOINT and AZURE_OPENAI_API_KEY must be set');
  }
  const normalizedEndpoint = endpoint.endsWith('/') ? endpoint : endpoint + '/';
  const baseURL = `${normalizedEndpoint}openai`;
  const azure = createAzure({
    baseURL,
    apiKey,
    apiVersion: AZURE_OPENAI_API_VERSION,
    useDeploymentBasedUrls: true,
  });
  return azure.chat(deployment);
}

/**
 * Get the AI model instance for a given model identifier.
 * The modelId is treated as the Azure deployment name; if not provided it
 * falls back to the default chat deployment.
 */
export function getAIModel(modelId?: string) {
  return buildAzureModel(modelId || DEFAULT_CHAT_MODEL);
}

/**
 * Generate a completion using the Azure Foundry-hosted model.
 *
 * @param modelId - Azure deployment name (e.g. 'gpt-5.4-1')
 * @param messages - Array of messages to send to the AI
 * @param systemPrompt - Optional system prompt to prepend
 * @param responseFormat - 'text' (default) or 'json_object'. For JSON mode we
 *   set the SDK-level `responseFormat: { type: 'json' }` AND append a strict
 *   "JSON only" instruction to the system prompt — belt-and-suspenders so the
 *   downstream callers can trust `JSON.parse(result)` to succeed.
 * @param temperature - Optional sampling temperature. `null`/`undefined` means
 *   "use the model's default". Tile-AI callers pass `tileCfg.temperature` here
 *   so the admin's per-tile slider actually reaches the model.
 */
export async function generateCompletion(
  modelId: string,
  messages: AIMessage[],
  systemPrompt?: string,
  responseFormat: 'text' | 'json_object' = 'text',
  temperature?: number | null
) {
  const model = buildAzureModel(modelId);

  const jsonHint =
    'WICHTIG: Antworte ausschließlich mit gültigem JSON. Keine Markdown-Code-Blöcke, kein erklärender Text davor oder danach.';
  const finalSystem = responseFormat === 'json_object'
    ? (systemPrompt ? `${systemPrompt}\n\n${jsonHint}` : jsonHint)
    : systemPrompt;

  const allMessages: AIMessage[] = finalSystem
    ? [{ role: 'system', content: finalSystem }, ...messages]
    : messages;

  // Convert multimodal AIContentBlocks to Vercel AI SDK content parts.
  // If the block list is just a single text block, flatten to a plain string.
  const cleanMime = (m: string) => (m || '').split(';')[0].trim() || 'image/png';
  const toVercelContent = (c: AIMessage['content']): any => {
    if (typeof c === 'string') return c;
    if (c.length === 1 && c[0].type === 'text') return c[0].text;
    return c.map(b => b.type === 'text'
      ? { type: 'text', text: b.text }
      : { type: 'image', image: Buffer.from(b.data, 'base64'), mediaType: cleanMime(b.mediaType) });
  };

  // Note: we deliberately do NOT pass `responseFormat: { type: 'json' }` to
  // generateText. gpt-5.4 (Reasoning-Modell) lehnt das einfache JSON-Mode-Flag
  // mit "API version not supported" ab — Reasoning-Modelle erwarten entweder
  // ein JSON-Schema oder gar kein Format-Flag. Stattdessen verlassen wir uns
  // auf den oben angehängten System-Prompt-Hinweis, der JSON-Output zuverlässig
  // erzwingt. Aufrufer machen sowieso einen defensiven Markdown-Strip vor
  // JSON.parse — siehe ai-coding-agent, bc-task-analyzer, profile-generator.
  const result = await generateText({
    model,
    messages: allMessages.map(m => ({ role: m.role, content: toVercelContent(m.content) })) as any,
    ...(typeof temperature === 'number' ? { temperature } : {}),
  });

  return result.text;
}

/**
 * Get a Vercel AI SDK model for use with generateText/streamObject/tools.
 * Same Azure Foundry binding as generateCompletion uses.
 */
export function getVercelAIModel(modelId?: string) {
  return buildAzureModel(modelId || DEFAULT_CHAT_MODEL);
}

/**
 * Generate a completion with tool-calling support.
 * Uses Vercel AI SDK generateText with maxSteps for automatic tool loop.
 */
export async function generateCompletionWithTools(
  modelId: string,
  messages: AIMessage[],
  systemPrompt: string,
  tools: ToolSet,
  options?: {
    maxSteps?: number;
    onStepFinish?: (step: StepResult<ToolSet>) => void | Promise<void>;
    abortSignal?: AbortSignal;
    temperature?: number | null;
  }
): Promise<{ text: string; steps: number; toolCalls: string[]; usage: { inputTokens: number; outputTokens: number; totalTokens: number } }> {
  const model = getVercelAIModel(modelId);

  const result = await generateText({
    model,
    system: systemPrompt,
    messages: messages.map(m => ({ role: m.role, content: m.content })) as any,
    tools,
    stopWhen: stepCountIs(options?.maxSteps ?? 15),
    onStepFinish: options?.onStepFinish as any,
    abortSignal: options?.abortSignal,
    ...(typeof options?.temperature === 'number' ? { temperature: options.temperature } : {}),
  });

  const allToolCalls = result.steps
    ?.flatMap(s => (s as any).toolCalls || [])
    .map((tc: any) => tc.toolName || 'unknown') || [];

  // V3: Sum token usage across all steps for cost tracking.
  // Vercel AI SDK exposes per-step usage; total is also on result.usage.
  const usage = (result as any).usage ?? {};
  const inputTokens = Number(usage.inputTokens ?? usage.promptTokens ?? 0);
  const outputTokens = Number(usage.outputTokens ?? usage.completionTokens ?? 0);
  const totalTokens = Number(usage.totalTokens ?? inputTokens + outputTokens);

  return {
    text: result.text,
    steps: result.steps?.length || 1,
    toolCalls: allToolCalls,
    usage: { inputTokens, outputTokens, totalTokens },
  };
}

/**
 * Get available AI models for the UI selector
 */
export { AVAILABLE_MODELS } from '@/shared/config/models';

/**
 * @deprecated Use AVAILABLE_MODELS from '@/shared/config/models' directly
 */
export function getAvailableModels() {
  return AVAILABLE_MODELS;
}
