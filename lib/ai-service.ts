import OpenAI from 'openai';
import { createAzure } from '@ai-sdk/azure';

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
 * Message type for AI communication
 */
export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Get the AI model instance based on the model ID
 *
 * @param modelId - The model identifier (e.g., 'glm-4.7', 'gpt-4o', 'claude-3-5-sonnet', 'azure-openai')
 * @returns An AI model instance configured for the specified provider
 */
export function getAIModel(modelId: string) {
  const isAzure = modelId.includes('azure');

  if (isAzure) {
    // Configure Azure OpenAI provider
    const azure = createAzure({
      apiKey: process.env.AZURE_OPENAI_API_KEY || '',
      resourceName: extractResourceName(process.env.AZURE_OPENAI_ENDPOINT || ''),
    });

    return azure.chat(process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o');
  } else {
    // Configure standard OpenAI provider (pointing to Z.ai or OpenAI)
    let baseURL = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
    
    // Auto-correct old Z.ai baseURLs if they are known to 404
    if (baseURL.includes('api.z.ai/v1')) {
        console.warn('Auto-correcting Z.ai base URL from /v1 to /api/coding/paas/v4/');
        baseURL = baseURL.replace('api.z.ai/v1', 'api.z.ai/api/coding/paas/v4/');
    }

    // Ensure Z.ai URLs always end with a slash for the OpenAI SDK
    if (baseURL.includes('api.z.ai') && !baseURL.endsWith('/')) {
        baseURL += '/';
    }
    
    const apiKey = process.env.OPENAI_API_KEY || '';
    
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

  // Standardize model name for Z.ai if it's a placeholder or unknown
  let activeModel = modelId;
  if (!modelId.includes('azure') && !modelId.includes('gpt') && !modelId.includes('claude') && !modelId.includes('glm')) {
      console.warn(`Unexpected model ID: ${modelId}. Defaulting to glm-4.7 for Z.ai.`);
      activeModel = 'glm-4.7';
  }

  // Check if it's Azure model
  if (modelId.includes('azure')) {
    // Import generateText dynamically for Azure
    const { generateText } = await import('ai');
    
    const result = await generateText({
      model: modelConfig as any,
      messages: allMessages as any,
    });

    return result.text;
  } else {
    // Use standard OpenAI SDK for Z.ai and OpenAI
    const { client } = modelConfig as { client: OpenAI; modelId: string };
    
    const completionParams: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model: activeModel,
      messages: allMessages.map(m => ({
        role: m.role,
        content: m.content,
      })),
    };

    if (responseFormat === 'json_object') {
      completionParams.response_format = { type: 'json_object' };
    }

    const response = await client.chat.completions.create(completionParams);

    return response.choices[0]?.message?.content || '';
  }
}

/**
 * Get available AI models for the UI selector
 * @returns Array of available model options
 */
export function getAvailableModels() {
  return [
    { value: 'glm-4.7', label: 'GLM-4.7 (Z.ai - Fast)' },
    { value: 'gpt-4o', label: 'GPT-4o (Azure/Z.ai)' },
    { value: 'claude-3-5-sonnet', label: 'Claude 3.5 Sonnet (Z.ai)' },
    { value: 'claude-sonnet-4.5', label: 'Claude Sonnet 4.5 (Z.ai)' },
    { value: 'azure-openai', label: 'Azure OpenAI (Enterprise)' },
  ];
}
