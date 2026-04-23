/**
 * Indexer helpers for the `symbols-<customer>` Azure Search index.
 *
 * Responsibilities:
 *   - `ensureSymbolsIndexExists()`: idempotent create/update of the index
 *     schema. Safe to call on every ingest (fast-paths when schema is current).
 *   - `indexSymbolsForFile()`: per-file replace — deletes any existing symbols
 *     for the given file_path, then uploads the fresh batch. Ensures renamed/
 *     removed symbols don't linger when a file is re-ingested.
 *   - `uploadSymbolsInBatches()`: low-level paged upload.
 */

import {
    SearchClient,
    SearchIndexClient,
    AzureKeyCredential,
    type SearchIndex,
} from "@azure/search-documents";
import type { ALSymbol } from "@/features/knowledge/lib/ingestion/al-symbols";
import {
    SYMBOL_INDEX_FIELDS,
    hashSymbolId,
    symbolToSearchDoc,
} from "./symbol-index-schema";

const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const UPLOAD_BATCH = 500; // Azure Search allows up to 1000 per request; 500 is safe headroom.
const DELETE_BATCH = 500;

function getIndexClient(): SearchIndexClient {
    if (!SEARCH_ENDPOINT || !SEARCH_KEY) {
        throw new Error("Azure Search env vars missing (AZURE_SEARCH_ENDPOINT / AZURE_SEARCH_KEY).");
    }
    return new SearchIndexClient(SEARCH_ENDPOINT, new AzureKeyCredential(SEARCH_KEY));
}

function getSearchClient(indexName: string): SearchClient<any> {
    return new SearchClient<any>(SEARCH_ENDPOINT, indexName, new AzureKeyCredential(SEARCH_KEY));
}

/**
 * Create the symbols index if missing, or merge additional fields into an
 * existing index. Never destroys data.
 */
export async function ensureSymbolsIndexExists(indexName: string): Promise<void> {
    const indexClient = getIndexClient();
    let def: SearchIndex;

    try {
        const existing = await indexClient.getIndex(indexName);
        const existingNames = new Set(existing.fields.map(f => f.name));
        const merged = [...existing.fields];
        for (const field of SYMBOL_INDEX_FIELDS) {
            if (!existingNames.has(field.name)) merged.push(field);
        }
        def = { ...existing, fields: merged };
    } catch (e: any) {
        if (e.statusCode !== 404) throw e;
        def = {
            name: indexName,
            fields: SYMBOL_INDEX_FIELDS,
        };
    }

    await indexClient.createOrUpdateIndex(def);
}

/**
 * Delete the symbols index. Idempotent — missing index is not an error.
 */
export async function deleteSymbolsIndex(indexName: string): Promise<void> {
    const indexClient = getIndexClient();
    try {
        await indexClient.deleteIndex(indexName);
    } catch (e: any) {
        const status = e?.statusCode ?? e?.code;
        const msg = e?.message ?? "";
        if (status === 404 || /was not found|no index/i.test(msg)) return;
        throw e;
    }
}

/**
 * Replace all symbols for a given `file_path` in the index. Old symbols are
 * deleted before the new batch is uploaded so renames/removals don't leak.
 *
 * If the index doesn't exist yet (fresh customer), `ensureSymbolsIndexExists`
 * must have been called beforehand (the ingestion pipeline does this lazily
 * on first AL file per session).
 */
export async function indexSymbolsForFile(
    indexName: string,
    filePath: string,
    symbols: ALSymbol[],
): Promise<{ deleted: number; uploaded: number }> {
    const client = getSearchClient(indexName);

    const deleted = await deleteExistingSymbolsForFile(client, filePath);
    const uploaded = await uploadSymbolsInBatches(client, symbols);
    return { deleted, uploaded };
}

async function deleteExistingSymbolsForFile(
    client: SearchClient<any>,
    filePath: string,
): Promise<number> {
    // Paginate over existing docs for this file and delete in batches.
    // `escape single-quote for OData filter` (Azure Search v2 OData syntax).
    const escaped = filePath.replace(/'/g, "''");
    const filter = `file_path eq '${escaped}'`;

    const idsToDelete: string[] = [];
    try {
        const results = await client.search("*", {
            filter,
            top: 1000,
            select: ["id"],
            includeTotalCount: false,
        });
        for await (const r of results.results) {
            const doc = r.document as any;
            if (doc.id) idsToDelete.push(doc.id);
        }
    } catch (e: any) {
        const status = e?.statusCode ?? e?.code;
        if (status === 404) return 0; // index missing — nothing to delete
        throw e;
    }

    if (idsToDelete.length === 0) return 0;

    for (let i = 0; i < idsToDelete.length; i += DELETE_BATCH) {
        const batch = idsToDelete.slice(i, i + DELETE_BATCH).map(id => ({ id }));
        await client.deleteDocuments(batch);
    }
    return idsToDelete.length;
}

async function uploadSymbolsInBatches(
    client: SearchClient<any>,
    symbols: ALSymbol[],
): Promise<number> {
    if (symbols.length === 0) return 0;

    const docs = symbols.map(symbolToSearchDoc);
    for (let i = 0; i < docs.length; i += UPLOAD_BATCH) {
        const batch = docs.slice(i, i + UPLOAD_BATCH);
        await client.uploadDocuments(batch);
    }
    return docs.length;
}

/** Re-export for callers that want to precompute hashes (e.g. to check membership). */
export { hashSymbolId };
