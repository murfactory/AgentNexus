
import {
    SearchClient,
    SearchIndexClient,
    AzureKeyCredential,
    SearchIndex
} from "@azure/search-documents";
import { listCustomers } from "../db/customers-client";
import { ensureIndexExists } from "@/app/api/knowledge-base/service";
import {
    ensureSymbolsIndexExists,
    deleteSymbolsIndex,
} from "../rag/symbol-upload";
import { symbolsIndexNameFromCustomerIndex } from "../rag/symbol-index-schema";
import {
    buildTranscriptSharedIndex,
    MEETING_TRANSCRIPTS_SHARED_INDEX,
    TRANSCRIPT_EXTRA_FIELDS,
} from "./transcript-index-schema";

// Configuration
const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;

// Known Indices Registry
// In a real multi-tenant app, this would come from a DB.
// Here we hardcode the logic for the "Federated" concept.
export const KNOWN_INDICES = {
    CORE: "bc-expert-index",      // The main index we've been using (Base App + Core)
    PARTNER: "bc-partner-index",  // Hypothetical Partner Extensions
    CUSTOMER: "bc-customer-index" // Hypothetical Customer Customizations
};

export interface SourceFacet {
  source: string;
  chunkCount: number;
  latestIndexedAt: string | null; // ISO timestamp or null if no chunk has one
  metadataType: string | null;    // most frequent type among this source's chunks
}

export class IndexManager {
    private indexClient: SearchIndexClient;
    private searchClients: Map<string, SearchClient<any>> = new Map();

    constructor() {
        if (!SEARCH_ENDPOINT || !SEARCH_KEY) {
            throw new Error("Azure Search Environment Variables missing.");
        }
        this.indexClient = new SearchIndexClient(SEARCH_ENDPOINT, new AzureKeyCredential(SEARCH_KEY));
    }

    /**
     * Get or Create a Search Client for a specific index.
     */
    public getClient(indexName: string): SearchClient<any> {
        if (this.searchClients.has(indexName)) {
            return this.searchClients.get(indexName)!;
        }

        const client = new SearchClient<any>(SEARCH_ENDPOINT, indexName, new AzureKeyCredential(SEARCH_KEY));
        this.searchClients.set(indexName, client);
        return client;
    }

    /**
     * Federated Search: Queries multiple indices in parallel and aggregates results.
     * @param query The user's search query
     * @param indices List of index names to search
     * @param options Search options (filter, top, select)
     */
    public async federatedSearch(
        query: string, 
        indices: string[] = [KNOWN_INDICES.CORE], 
        options: any = {}
    ): Promise<any[]> {
        
        // Deduplicate indices
        const uniqueIndices = [...new Set(indices)];
        
        console.log(`[Federated Search] Querying: ${uniqueIndices.join(", ")}`);

        const searchPromises = uniqueIndices.map(async (indexName) => {
            try {
                const client = this.getClient(indexName);
                const searchResults = await client.search(query, {
                    ...options,
                    // If we want equal distribution, we might divide 'top' by count? 
                    // No, usually ask for 'top' from each and Rerank later.
                    top: options.top || 5 
                });

                const results = [];
                for await (const result of searchResults.results) {
                    results.push({
                        ...result,
                        __origin_index: indexName // Tag source index
                    });
                }
                return results;
            } catch (e) {
                console.warn(`[Federated Search] Failed to query index '${indexName}':`, e);
                return []; // Fail safe for one index
            }
        });

        const allResults = await Promise.all(searchPromises);
        
        // Flatten
        const flatResults = allResults.flat();

        // Simple Score sort (Azure returns score, we assume they are comparable across indices for now)
        // In reality, scores might need normalization or Reranking (Reciprocal Rank Fusion).
        // For V2, simple sort is acceptable.
        flatResults.sort((a, b) => (b.score || 0) - (a.score || 0));

        // Limit total return
        const totalLimit = options.top ? options.top * uniqueIndices.length : 10; // Allow a bit more than single top
        return flatResults.slice(0, totalLimit);
    }

    /**
     * Returns { slug, name, indexName, chunkCount? } for each Customer in DB.
     * chunkCount is best-effort (swallows errors per-customer).
     */
    public async listCustomerIndices(): Promise<
      { slug: string; name: string; indexName: string; chunkCount: number }[]
    > {
      const customers = await listCustomers();
      const results = await Promise.all(
        customers.map(async (c) => {
          let chunkCount = 0;
          try {
            const client = this.getClient(c.primary_index);
            const r = await client.search("*", { top: 0, includeTotalCount: true });
            chunkCount = r.count ?? 0;
          } catch {
            chunkCount = 0;
          }
          return { slug: c.slug, name: c.name, indexName: c.primary_index, chunkCount };
        })
      );
      return results;
    }

    /**
     * Ensures a customer-specific chunk index exists with the shared schema.
     * Delegates to the existing service logic so the schema definition stays
     * in one place (see CHUNK_INDEX_FIELDS in app/api/knowledge-base/service).
     */
    public async ensureCustomerIndex(indexName: string): Promise<void> {
      // delegate to the existing service logic to keep schema in one place
      await ensureIndexExists(() => {}, indexName);
    }

    /**
     * Delete an Azure Search index. No-op if the index is already missing
     * so callers can run this safely as part of a customer-delete flow.
     */
    public async deleteCustomerIndex(indexName: string): Promise<void> {
      try {
        await this.indexClient.deleteIndex(indexName);
      } catch (e: any) {
        const status = e?.statusCode ?? e?.code;
        const msg = e?.message ?? "";
        if (status === 404 || /was not found|no index/i.test(msg)) return;
        throw e;
      } finally {
        this.searchClients.delete(indexName);
      }
    }

    /**
     * Ensures the companion symbols index exists for a customer. The name is
     * derived from the chunk-index name via `customer-<slug>` → `symbols-<slug>`.
     * Called alongside `ensureCustomerIndex` on customer provisioning and
     * lazily on first AL-file ingest for existing customers.
     *
     * Returns null for non-customer indices (e.g. the global `bc-expert-index`)
     * — the symbols-* concept is per-customer and we intentionally don't spawn
     * companion indices for shared / global indices.
     */
    public async ensureSymbolsIndex(customerIndexName: string): Promise<string | null> {
      const symbolsIndex = symbolsIndexNameFromCustomerIndex(customerIndexName);
      if (!symbolsIndex) return null;
      await ensureSymbolsIndexExists(symbolsIndex);
      return symbolsIndex;
    }

    /**
     * Delete the companion symbols index. Idempotent. No-op for non-customer
     * indices (they never had a companion).
     */
    public async deleteSymbolsIndex(customerIndexName: string): Promise<void> {
      const symbolsIndex = symbolsIndexNameFromCustomerIndex(customerIndexName);
      if (!symbolsIndex) return;
      await deleteSymbolsIndex(symbolsIndex);
      this.searchClients.delete(symbolsIndex);
    }

    /**
     * Returns faceted source info for an index, including chunk count per source,
     * the latest `indexed_at` timestamp and the dominant metadata_type.
     * Used for "freshness" displays in the Customer Hub.
     */
    public async getIndexSourceFacets(indexName: string): Promise<SourceFacet[]> {
      const client = this.getClient(indexName);

      // 1) facet by metadata_source
      // Azure Search throws when the index is missing (e.g. freshly-created
      // customer whose index wasn't provisioned). Treat that as "no sources yet"
      // so the customer hub can still render instead of 500'ing the whole page.
      let facets: Array<{ value: string; count: number }> = [];
      try {
        const facetQ = await client.search("*", {
          top: 0,
          facets: ["metadata_source,count:1000"],
        });
        facets = (facetQ.facets?.["metadata_source"] ?? []) as Array<{ value: string; count: number }>;
      } catch (e: any) {
        const msg = e?.message ?? "";
        const status = e?.statusCode ?? e?.code;
        if (status === 404 || /was not found|no index/i.test(msg)) {
          return [];
        }
        console.warn(`[IndexManager] facet query failed for ${indexName}: ${msg}`);
        return [];
      }

      // 2) for each source, fetch most recent indexed_at + dominant metadata_type
      const results: SourceFacet[] = [];
      for (const f of facets) {
        let latestIndexedAt: string | null = null;
        let metadataType: string | null = null;
        try {
          const r = await client.search("*", {
            filter: `metadata_source eq '${f.value.replace(/'/g, "''")}'`,
            top: 1,
            orderBy: ["indexed_at desc"],
            select: ["indexed_at", "metadata_type"],
          });
          for await (const hit of r.results) {
            const d: any = hit.document;
            latestIndexedAt = d.indexed_at ?? null;
            metadataType = d.metadata_type ?? null;
            break;
          }
        } catch {
          // swallow — source stays with null timestamp
        }
        results.push({
          source: f.value,
          chunkCount: f.count,
          latestIndexedAt,
          metadataType,
        });
      }
      // default sort: freshest first, null last
      results.sort((a, b) => {
        if (a.latestIndexedAt && !b.latestIndexedAt) return -1;
        if (!a.latestIndexedAt && b.latestIndexedAt) return 1;
        if (!a.latestIndexedAt && !b.latestIndexedAt) return a.source.localeCompare(b.source);
        return b.latestIndexedAt!.localeCompare(a.latestIndexedAt!);
      });
      return results;
    }

    /**
     * Checks if indices exist and creates them if needed (Schema Management).
     * This ensures our Federated Search doesn't crash on missing indices.
     */
    public async ensureIndicesExist(schema: SearchIndex) {
        const requiredIndices = Object.values(KNOWN_INDICES);

        for (const indexName of requiredIndices) {
            try {
                // Check if exists
                await this.indexClient.getIndex(indexName);
            } catch (e: any) {
                if (e.statusCode === 404) {
                    // Create
                    console.log(`[IndexManager] Creating missing index: ${indexName}`);
                    const newSchema = { ...schema, name: indexName };
                    await this.indexClient.createIndex(newSchema);
                }
            }
        }
    }

    /**
     * Ensures the global shared meeting-transcripts index exists.
     * Creates it with the full transcript schema if missing. Idempotent.
     */
    public async ensureMeetingTranscriptsSharedIndex(): Promise<void> {
        try {
            await this.indexClient.getIndex(MEETING_TRANSCRIPTS_SHARED_INDEX);
            return; // exists
        } catch (e: any) {
            if (e?.statusCode !== 404) throw e;
        }
        const def = buildTranscriptSharedIndex();
        await this.indexClient.createIndex(def as any);
        console.log(`[index-manager] Created index ${MEETING_TRANSCRIPTS_SHARED_INDEX}`);
    }

    /**
     * Stellt sicher dass ein Customer-Index die zusätzlichen Transcript-Felder
     * (transcript_id, customer_slug, occurred_at, uploaded_by) als optionale
     * Felder hat. Idempotent — wenn alle vorhanden, no-op.
     */
    public async ensureTranscriptFieldsOnCustomerIndex(indexName: string): Promise<void> {
        try {
            const existing = await this.indexClient.getIndex(indexName);
            const fieldNames = new Set((existing.fields as any[]).map((f) => f.name));
            const missing = TRANSCRIPT_EXTRA_FIELDS.filter((f) => !fieldNames.has(f.name));
            if (missing.length === 0) return;
            const updated = {
                ...existing,
                fields: [...(existing.fields as any[]), ...missing.map((f) => ({ ...f }))],
            };
            await this.indexClient.createOrUpdateIndex(updated);
            console.log(`[index-manager] Augmented ${indexName} with ${missing.length} transcript fields`);
        } catch (e: any) {
            if (e?.statusCode === 404) {
                console.warn(`[index-manager] Cannot augment missing index ${indexName}`);
                return;
            }
            throw e;
        }
    }
}

// Singleton Instance
export const indexManager = new IndexManager();
