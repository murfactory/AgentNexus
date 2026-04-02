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

/** Default model for general chat / RAG responses */
export const DEFAULT_CHAT_MODEL = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || 'gpt-4o';

/** Default model for embeddings */
export const DEFAULT_EMBEDDING_MODEL = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || 'text-embedding-3-large';

/** Default model for deep analysis (knowledge base) */
export const DEFAULT_ANALYSIS_MODEL = process.env.AZURE_LLM_ANALYSIS_DEPLOYMENT || 'gpt-5.2-chat';

/** Default model for agents (LangGraph, Swarm, Debug, etc.) */
export const DEFAULT_AGENT_MODEL = process.env.AGENT_DEFAULT_MODEL || 'gpt-4o';

/** Default model for intent classification (fast, deterministic) */
export const DEFAULT_INTENT_MODEL = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || 'gpt-4o';

/** Default model for Claude Code service */
export const DEFAULT_CLAUDE_MODEL = 'claude-3-5-sonnet-20241022';

/** Default model for BC task analysis */
export const DEFAULT_BC_ANALYZER_MODEL = process.env.AGENT_DEFAULT_MODEL || 'claude-sonnet-4.5';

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

/** Max tokens for Claude Code generation */
export const MAX_TOKENS_CLAUDE_CODE = 8000;

/** Max tokens for fallback chat responses */
export const MAX_TOKENS_CHAT_FALLBACK = 4000;

/** Daily token quota */
export const MAX_DAILY_TOKENS = parseInt(process.env.MAX_DAILY_TOKENS || '100000');

// ── API Versions ──────────────────────────────────────────────────

/** Azure OpenAI API version for chat */
export const AZURE_OPENAI_API_VERSION = process.env.AZURE_OPENAI_API_VERSION || '2024-02-15-preview';

/** Azure OpenAI API version for embeddings */
export const AZURE_OPENAI_EMBEDDING_API_VERSION = '2023-05-15';

/** Azure DevOps API version */
export const ADO_API_VERSION = '7.1';

// ── Agent Limits ──────────────────────────────────────────────────

/** Max iterations for LangGraph agent loops */
export const MAX_AGENT_ITERATIONS = 10;
