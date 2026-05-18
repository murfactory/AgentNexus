// shared/lib/mcp/rate-limit.ts
//
// Leaky-bucket rate-limiter with separate buckets per mutation class.
// Read ops: configurable via MCP_READ_RATE_LIMIT_PER_MIN (fallback to
//   legacy MCP_RATE_LIMIT_PER_MIN, default 60/min).
// Write ops: configurable via MCP_WRITE_RATE_LIMIT_PER_MIN (default 20/min).
//
// V1 backward-compat: all V1 tools are "read", so the read bucket holds at
// 60/min and V1 users see no behavioral difference.
import type { MutationClass } from "./types";

const READ_LIMIT  = Number(process.env.MCP_READ_RATE_LIMIT_PER_MIN ?? process.env.MCP_RATE_LIMIT_PER_MIN ?? 60);
const WRITE_LIMIT = Number(process.env.MCP_WRITE_RATE_LIMIT_PER_MIN ?? 20);

interface Bucket { tokens: number; lastRefill: number; }
const buckets: Map<string, { read: Bucket; write: Bucket }> = new Map();

function refill(bucket: Bucket, limitPerMin: number): void {
  const now = Date.now();
  const elapsed = (now - bucket.lastRefill) / 1000;
  bucket.tokens = Math.min(limitPerMin, bucket.tokens + (limitPerMin / 60) * elapsed);
  bucket.lastRefill = now;
}

export function checkRateLimit(
  userKey: string,
  cls: MutationClass = "read",
): { ok: boolean; retryAfterSec?: number } {
  let pair = buckets.get(userKey);
  if (!pair) {
    pair = {
      read:  { tokens: READ_LIMIT,  lastRefill: Date.now() },
      write: { tokens: WRITE_LIMIT, lastRefill: Date.now() },
    };
    buckets.set(userKey, pair);
  }

  const bucket = cls === "read" ? pair.read : pair.write;
  const limit  = cls === "read" ? READ_LIMIT : WRITE_LIMIT;
  refill(bucket, limit);

  if (bucket.tokens < 1) {
    return { ok: false, retryAfterSec: Math.ceil(60 / limit) };
  }
  bucket.tokens -= 1;
  return { ok: true };
}

