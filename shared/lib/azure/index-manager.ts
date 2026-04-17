
import {
    SearchClient,
    SearchIndexClient,
    AzureKeyCredential,
    SearchIndex
} from "@azure/search-documents";
import { listCustomers } from "../db/customers-client";
import { ensureIndexExists } from "@/app/api/knowledge-base/service";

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

export class IndexManager {
    private indexClient: SearchIndexClient;
    private searchClients: Map<string, SearchClient<any>> = new Map();

    constructor() {
        if (!SEARCH_ENDPOINT || !SEARCH_KEY) {
            throw new Error("Azure Search Enviroment Variables missing.");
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
}

// Singleton Instance
export const indexManager = new IndexManager();
