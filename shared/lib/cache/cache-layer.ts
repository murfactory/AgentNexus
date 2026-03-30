
interface CacheItem<T> {
    data: T;
    expiresAt: number;
}

/**
 * In-Memory Caching Layer for high-frequency data (like RAG results or embeddings).
 */
export class CacheLayer {
    private cache: Map<string, CacheItem<any>> = new Map();
    private readonly defaultTTL = 1000 * 60 * 5; // 5 Minutes

    set(key: string, value: any, ttlMs?: number) {
        const expiresAt = Date.now() + (ttlMs || this.defaultTTL);
        this.cache.set(key, { data: value, expiresAt });
    }

    get(key: string): any | null {
        const item = this.cache.get(key);
        if (!item) return null;

        if (Date.now() > item.expiresAt) {
            this.cache.delete(key);
            return null;
        }

        console.log(`[Cache] Hit for key: ${key}`);
        return item.data;
    }

    clear() {
        this.cache.clear();
    }
}

export const cacheLayer = new CacheLayer();
