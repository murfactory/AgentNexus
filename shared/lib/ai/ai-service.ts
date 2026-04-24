import OpenAI from 'openai';
import { createAzure } from '@ai-sdk/azure';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, stepCountIs, type ToolSet, type StepResult } from 'ai';
import { AVAILABLE_MODELS } from '@/shared/config/models';
import { DEFAULT_CHAT_MODEL } from '@/shared/config/defaults';

/**
 * AI Model Configuration Interface
 */
export interface AIModelConfig {
  provider: 'openai' | 'azure';
  model: string;
  apiKey: string;
  baseURL?: string;
  endpoint?: string;
  deployment?: string;
}

/**
 * Content block for multimodal messages. Text is always allowed; image blocks
 * carry base64-encoded bytes plus a MIME type so every downstream provider
 * (OpenAI-compatible, Vercel AI SDK / Azure) can render them consistently.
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
 * Get the AI model instance based on the model ID
 *
 * @param modelId - The model identifier (e.g., 'glm-4.7', 'gpt-4o', 'claude-3-5-sonnet', 'azure-openai')
 * @returns An AI model instance configured for the specified provider
 */
export function getAIModel(modelId: string) {
  if (modelId === 'claude-sonnet-4-6') {
    return getFoundryClaudeModel();
  }
  if (modelId === 'gpt-5.4') {
    return getFoundryGpt54Model();
  }

  const isAzure = modelId.includes('azure');

  if (isAzure) {
    // Configure Azure OpenAI provider
    const azure = createAzure({
      apiKey: process.env.AZURE_OPENAI_API_KEY || '',
      resourceName: extractResourceName(process.env.AZURE_OPENAI_ENDPOINT || ''),
    });

    return azure.chat(process.env.AZURE_OPENAI_DEPLOYMENT || DEFAULT_CHAT_MODEL);
  } else {
    // Configure standard OpenAI provider (pointing to Z.ai or OpenAI)
    let baseURL = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
    
    // Auto-correct old Z.ai baseURLs if they are known to 404
    if (baseURL.includes('api.z.ai/v1')) {
        console.warn('Auto-correcting Z.ai base URL from /v1 to /api/paas/v4/');
        baseURL = baseURL.replace('api.z.ai/v1', 'api.z.ai/api/paas/v4/');
    }
    
    // Also correct the coding endpoint to standard endpoint
    if (baseURL.includes('api.z.ai/api/coding/paas/v4')) {
        console.warn('Auto-correcting Z.ai base URL from /api/coding/paas/v4 to /api/paas/v4/');
        baseURL = baseURL.replace('api.z.ai/api/coding/paas/v4', 'api.z.ai/api/paas/v4');
    }

    // Ensure Z.ai URLs always end with a slash for the OpenAI SDK
    if (baseURL.includes('api.z.ai') && !baseURL.endsWith('/')) {
        baseURL += '/';
    }
    
    console.log(`[AI Service] Using base URL: ${baseURL}`);
    
    // Flexible API Key resolution for Z.ai / Hybrid setups
    const apiKey = process.env.OPENAI_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.GH_TOKEN_AL_APP_FACTORY || '';
    
    // Create OpenAI client with custom base URL
    const openai = new OpenAI({
      apiKey,
      baseURL,
    });

    return {
      modelId,
      client: openai,
    };
  }
}

/**
 * Extract Azure resource name from endpoint URL
 * @param endpoint - Azure OpenAI endpoint URL
 * @returns Resource name
 */
function extractResourceName(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    return url.hostname.split('.')[0];
  } catch {
    return '';
  }
}

/**
 * Build the Azure Foundry-hosted Claude model binding.
 * Validates required env vars and returns the deployment-bound azure model.
 * Shared by getAIModel and getVercelAIModel to avoid drift.
 */
function getFoundryClaudeModel() {
  const endpoint = process.env.AZURE_FOUNDRY_CLAUDE_ENDPOINT;
  const apiKey = process.env.AZURE_FOUNDRY_CLAUDE_API_KEY;
  const deployment = process.env.AZURE_FOUNDRY_CLAUDE_DEPLOYMENT;
  const missing = [
    !endpoint && 'AZURE_FOUNDRY_CLAUDE_ENDPOINT',
    !apiKey && 'AZURE_FOUNDRY_CLAUDE_API_KEY',
    !deployment && 'AZURE_FOUNDRY_CLAUDE_DEPLOYMENT',
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`Foundry Claude env missing: ${missing.join(', ')}`);
  }
  const resourceName = extractResourceName(endpoint!);
  if (!resourceName) {
    throw new Error(`Foundry Claude endpoint invalid URL: ${endpoint}`);
  }
  const azure = createAzure({
    resourceName,
    apiKey: apiKey!,
    apiVersion: '2024-12-01-preview',
  });
  return azure(deployment!);
}

/**
 * Build the Azure Foundry-hosted GPT-5.4 model binding (data-zone-compliant resource).
 * Validates required env vars and returns the deployment-bound azure model.
 */
function getFoundryGpt54Model() {
  const endpoint = process.env.AZURE_FOUNDRY_GPT54_ENDPOINT;
  const apiKey = process.env.AZURE_FOUNDRY_GPT54_API_KEY;
  const deployment = process.env.AZURE_FOUNDRY_GPT54_DEPLOYMENT;
  const missing = [
    !endpoint && 'AZURE_FOUNDRY_GPT54_ENDPOINT',
    !apiKey && 'AZURE_FOUNDRY_GPT54_API_KEY',
    !deployment && 'AZURE_FOUNDRY_GPT54_DEPLOYMENT',
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`Foundry GPT-5.4 env missing: ${missing.join(', ')}`);
  }
  const resourceName = extractResourceName(endpoint!);
  if (!resourceName) {
    throw new Error(`Foundry GPT-5.4 endpoint invalid URL: ${endpoint}`);
  }
  const azure = createAzure({
    resourceName,
    apiKey: apiKey!,
    apiVersion: '2024-12-01-preview',
  });
  return azure(deployment!);
}

/**
 * Generate a completion using the specified AI model
 *
 * @param modelId - The model identifier
 * @param messages - Array of messages to send to the AI
 * @param systemPrompt - Optional system prompt to prepend
 * @returns The AI's response
 */
export async function generateCompletion(
  modelId: string,
  messages: AIMessage[],
  systemPrompt?: string,
  responseFormat: 'text' | 'json_object' = 'text'
) {
  const modelConfig = getAIModel(modelId);
  
  const allMessages: AIMessage[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }, ...messages]
    : messages;

  // Standardize model name for Z.ai
  let activeModel = modelId;
  
  // Z.ai/ZhipuAI models should be lowercase (glm-4.7, glm-5, not GLM-4.7)
  if (activeModel.toUpperCase().startsWith('GLM-')) {
      activeModel = activeModel.toLowerCase();
      console.log(`[AI Service] Normalized model name to lowercase: ${activeModel}`);
  }

  // Default to glm-5 if model doesn't match known patterns
  if (!modelId.includes('azure') && !modelId.toLowerCase().includes('gpt') && !modelId.toLowerCase().includes('claude') && !modelId.toLowerCase().includes('glm')) {
      console.warn(`Unexpected model ID: ${modelId}. Defaulting to glm-5 for Z.ai.`);
      activeModel = 'glm-5';
  }

  // Check if it's Azure model (includes Foundry-hosted Claude / GPT-5.4)
  if (modelId.includes('azure') || modelId === 'claude-sonnet-4-6' || modelId === 'gpt-5.4') {
    // Import generateText dynamically for Azure
    const { generateText } = await import('ai');

    // Convert multimodal AIContentBlocks to Vercel AI SDK content parts.
    // If the block list is just a single text block, flatten to a plain string
    // — some providers reject array-shaped content when no vision is used.
    const cleanMime = (m: string) => (m || '').split(';')[0].trim() || 'image/png';
    const toVercelContent = (c: AIMessage['content']): any => {
      if (typeof c === 'string') return c;
      if (c.length === 1 && c[0].type === 'text') return c[0].text;
      return c.map(b => b.type === 'text'
        ? { type: 'text', text: b.text }
        : { type: 'image', image: Buffer.from(b.data, 'base64'), mediaType: cleanMime(b.mediaType) });
    };

    const result = await generateText({
      model: modelConfig as any,
      messages: allMessages.map(m => ({ role: m.role, content: toVercelContent(m.content) })) as any,
    });

    return result.text;
  } else {
    // Use standard OpenAI SDK for Z.ai and OpenAI
    const { client } = modelConfig as { client: OpenAI; modelId: string };

    // Convert AIContentBlocks to OpenAI chat content parts. Images become
    // data-URL image_url parts; text stays text. Single-text blocks flatten
    // to a plain string so OpenAI-compatible proxies that don't accept
    // array content for simple text prompts keep working.
    const cleanMimeOpenAI = (m: string) => (m || '').split(';')[0].trim() || 'image/png';
    const toOpenAIContent = (c: AIMessage['content']): any => {
      if (typeof c === 'string') return c;
      if (c.length === 1 && c[0].type === 'text') return c[0].text;
      return c.map(b => b.type === 'text'
        ? { type: 'text', text: b.text }
        : { type: 'image_url', image_url: { url: `data:${cleanMimeOpenAI(b.mediaType)};base64,${b.data}` } });
    };

    const completionParams: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model: activeModel,
      messages: allMessages.map(m => ({
        role: m.role,
        content: toOpenAIContent(m.content),
      })) as any,
    };

    if (responseFormat === 'json_object') {
      completionParams.response_format = { type: 'json_object' };
    }

    try {
      console.log(`[AI Service] Calling model: ${activeModel}`);
      console.log(`[AI Service] Base URL: ${client.baseURL}`);
      console.log(`[AI Service] API Key present: ${process.env.OPENAI_API_KEY ? 'Yes (length: ' + process.env.OPENAI_API_KEY.length + ')' : 'No'}`);
      
      const response = await client.chat.completions.create(completionParams);
      
      console.log(`[AI Service] Response received. Status: ${response ? 'OK' : 'Empty'}`);
      return response.choices[0]?.message?.content || '';
    } catch (error: any) {
      console.error(`[AI Service] Error calling AI provider: ${error.message}`);
      console.error(`[AI Service] Model requested: ${activeModel}`);
      console.error(`[AI Service] Base URL: ${client.baseURL}`);
      if (error.response) {
        console.error(`Status: ${error.response.status}`);
        console.error(`Data: ${JSON.stringify(error.response.data)}`);
      }
      // Log more details for debugging Z.ai errors
      if (error.code) {
        console.error(`[AI Service] Z.ai Error Code: ${error.code}`);
      }
      if (error.error) {
        console.error(`[AI Service] Error details: ${JSON.stringify(error.error)}`);
      }
      throw error; // Re-throw to be handled by the route
    }
  }
}

/**
 * Get a Vercel AI SDK model for use with generateText/tools.
 * Works for both Azure and OpenAI-compatible providers (Z.ai, GLM, etc.)
 */
export function getVercelAIModel(modelId: string) {
  if (modelId === 'claude-sonnet-4-6') {
    return getFoundryClaudeModel();
  }
  if (modelId === 'gpt-5.4') {
    return getFoundryGpt54Model();
  }

  if (modelId.includes('azure')) {
    const azure = createAzure({
      apiKey: process.env.AZURE_OPENAI_API_KEY || '',
      resourceName: extractResourceName(process.env.AZURE_OPENAI_ENDPOINT || ''),
    });
    return azure.chat(process.env.AZURE_OPENAI_DEPLOYMENT || DEFAULT_CHAT_MODEL);
  }

  let baseURL = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  if (baseURL.includes('api.z.ai/v1')) {
    baseURL = baseURL.replace('api.z.ai/v1', 'api.z.ai/api/paas/v4/');
  }
  if (baseURL.includes('api.z.ai/api/coding/paas/v4')) {
    baseURL = baseURL.replace('api.z.ai/api/coding/paas/v4', 'api.z.ai/api/paas/v4');
  }
  if (baseURL.includes('api.z.ai') && !baseURL.endsWith('/')) {
    baseURL += '/';
  }

  const apiKey = process.env.OPENAI_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || '';
  const provider = createOpenAI({ apiKey, baseURL, name: 'openai-compat' });

  let activeModel = modelId;
  if (activeModel.toUpperCase().startsWith('GLM-')) {
    activeModel = activeModel.toLowerCase();
  }

  return provider(activeModel);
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
  }
): Promise<{ text: string; steps: number; toolCalls: string[] }> {
  const model = getVercelAIModel(modelId);

  const result = await generateText({
    model,
    system: systemPrompt,
    messages: messages.map(m => ({ role: m.role, content: m.content })) as any,
    tools,
    stopWhen: stepCountIs(options?.maxSteps ?? 15),
    onStepFinish: options?.onStepFinish as any,
    abortSignal: options?.abortSignal,
  });

  const allToolCalls = result.steps
    ?.flatMap(s => (s as any).toolCalls || [])
    .map((tc: any) => tc.toolName || 'unknown') || [];

  return {
    text: result.text,
    steps: result.steps?.length || 1,
    toolCalls: allToolCalls,
  };
}

/**
 * Get available AI models for the UI selector
 * @returns Array of available model options
 */
export { AVAILABLE_MODELS } from '@/shared/config/models';

/**
 * Get available AI models for the UI selector
 * @returns Array of available model options
 * @deprecated Use AVAILABLE_MODELS from '@/shared/config/models' directly
 */
export function getAvailableModels() {
  return AVAILABLE_MODELS;
}
