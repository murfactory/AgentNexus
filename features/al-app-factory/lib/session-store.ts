// features/al-app-factory/lib/session-store.ts
// Optimistic client-only cache to bridge auto-save latency.
// DB is the source of truth — never used on load, only as safety net.
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

const KEY_PREFIX = "al-app-factory-session:";

interface FactoryCache {
    blueprint: ProposalBlueprint | null;
    updatedAt: string;
}

export function cacheSession(sessionId: string, payload: FactoryCache): void {
    try { localStorage.setItem(KEY_PREFIX + sessionId, JSON.stringify(payload)); } catch { /* noop */ }
}

export function dropCache(sessionId: string): void {
    try { localStorage.removeItem(KEY_PREFIX + sessionId); } catch { /* noop */ }
}
