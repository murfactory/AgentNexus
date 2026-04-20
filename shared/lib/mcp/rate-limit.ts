// shared/lib/mcp/rate-limit.ts
interface Bucket { tokens: number; lastRefill: number; }

const buckets = new Map<string, Bucket>();
const DEFAULT_MAX = Number(process.env.MCP_RATE_LIMIT_PER_MIN ?? 60);
const WINDOW_MS = 60_000;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs?: number;
}

export class RateLimitError extends Error {
  public readonly code = "rate_limit";
  constructor(public retryAfterMs: number) {
    super(`rate_limit_exceeded retry_after_ms=${retryAfterMs}`);
  }
}

export function checkRateLimit(userId: number, max = DEFAULT_MAX): RateLimitResult {
  const key = String(userId);
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: max, lastRefill: now };

  const elapsed = now - b.lastRefill;
  b.tokens = Math.min(max, b.tokens + (elapsed / WINDOW_MS) * max);
  b.lastRefill = now;

  if (b.tokens < 1) {
    const msUntilNext = Math.ceil(((1 - b.tokens) / max) * WINDOW_MS);
    buckets.set(key, b);
    return { allowed: false, retryAfterMs: msUntilNext };
  }

  b.tokens -= 1;
  buckets.set(key, b);
  return { allowed: true };
}

export function assertRateLimit(userId: number): void {
  const r = checkRateLimit(userId);
  if (!r.allowed) throw new RateLimitError(r.retryAfterMs ?? 1000);
}
