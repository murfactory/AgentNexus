import { SearchClient, AzureKeyCredential } from "@azure/search-documents";
import { AzureOpenAI } from "openai";

/**
 * RAG Search Helper — for enriching Claude prompts with relevant knowledge.
 *
 * Design principles:
 * - Hybrid search (vector + full-text) for best recall
 * - Strict score threshold (default 0.6) to avoid irrelevant noise
 * - Limited top-N (default 5) to keep prompts focused
 * - Explicit source citation so Claude can reference
 * - Anti-hallucination: return empty array if nothing passes threshold
 */

export interface RagHit {
    source: string;
    object: string | null;
    type: string | null;
    content: string;
    score: number;
    lineStart?: number;
    lineEnd?: number;
}

export interface RagSearchOptions {
    indexName: string;
    query: string;
    topK?: number;
    scoreThreshold?: number;
    filter?: string;
}

const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
const EMBEDDING_API_VERSION = process.env.AZURE_OPENAI_EMBEDDING_API_VERSION || "2024-02-15-preview";

function getOpenAIClient(): AzureOpenAI {
    // Temp-unset OPENAI_BASE_URL so Azure client uses endpoint
    const tempBaseUrl = process.env.OPENAI_BASE_URL;
    delete process.env.OPENAI_BASE_URL;
    const client = new AzureOpenAI({
        apiKey: process.env.AZURE_OPENAI_API_KEY!,
        endpoint: process.env.AZURE_OPENAI_ENDPOINT!,
        apiVersion: EMBEDDING_API_VERSION,
    });
    if (tempBaseUrl) process.env.OPENAI_BASE_URL = tempBaseUrl;
    return client;
}

/**
 * Hybrid search (vector + keyword) in a given index.
 * Returns empty array if Azure Search not configured or nothing passes threshold.
 */
export async function ragSearch(opts: RagSearchOptions): Promise<RagHit[]> {
    const {
        indexName,
        query,
        topK = 5,
        scoreThreshold = 0.6,
        filter,
    } = opts;

    if (!indexName || !query || !process.env.AZURE_SEARCH_ENDPOINT || !process.env.AZURE_SEARCH_KEY) {
        return [];
    }

    try {
        // 1. Embed query
        const openai = getOpenAIClient();
        const embedResponse = await openai.embeddings.create({
            model: EMBEDDING_DEPLOYMENT,
            input: query.substring(0, 8000), // truncate long queries
        });
        const vector = embedResponse.data[0].embedding;

        // 2. Hybrid search
        const searchClient = new SearchClient(
            process.env.AZURE_SEARCH_ENDPOINT!,
            indexName,
            new AzureKeyCredential(process.env.AZURE_SEARCH_KEY!),
        );

        const results = await searchClient.search(query.substring(0, 500), {
            vectorSearchOptions: {
                queries: [
                    {
                        kind: "vector",
                        vector,
                        kNearestNeighborsCount: topK * 3,
                        fields: ["content_vector"],
                    } as any,
                ],
            },
            select: ["content", "metadata_source", "metadata_object", "metadata_type", "metadata_line_start", "metadata_line_end"],
            top: topK * 2,
            filter,
        } as any);

        // 3. Collect + filter by score
        const hits: RagHit[] = [];
        for await (const r of results.results) {
            const doc = r.document as any;
            const score = r.score ?? 0;
            if (score < scoreThreshold) continue;
            hits.push({
                source: doc.metadata_source || "unknown",
                object: doc.metadata_object || null,
                type: doc.metadata_type || null,
                content: String(doc.content || "").substring(0, 2000),
                score,
                lineStart: doc.metadata_line_start,
                lineEnd: doc.metadata_line_end,
            });
            if (hits.length >= topK) break;
        }

        return hits;
    } catch (err: any) {
        console.warn(`[ragSearch] failed for index ${indexName}:`, err.message);
        return [];
    }
}

/**
 * Format RAG hits into a Markdown section for inclusion in a Claude prompt.
 * Explicitly instructs Claude to cite and not invent.
 */
export function formatRagContext(hits: RagHit[], label: string = "Kunden-Wissen"): string {
    if (hits.length === 0) return "";

    const parts: string[] = [];
    parts.push(`\n## Relevanter Kontext aus ${label}\n`);
    parts.push(`**WICHTIG:** Nutze die folgenden Quellen als Referenz. Wenn du dich auf eine Quelle beziehst, zitiere sie mit \`[Quelle: <name>]\`. Erfinde KEINE Objekte, Felder oder Zusammenhänge die hier nicht dokumentiert sind.\n`);

    for (const hit of hits) {
        const lineInfo = hit.lineStart && hit.lineEnd ? ` (Zeile ${hit.lineStart}-${hit.lineEnd})` : "";
        const objectInfo = hit.object ? ` — ${hit.object}` : "";
        parts.push(`\n### [Quelle: ${hit.source}${objectInfo}]${lineInfo} (Score: ${hit.score.toFixed(2)})`);
        parts.push(`Typ: ${hit.type || "n/a"}`);
        parts.push("```");
        parts.push(hit.content);
        parts.push("```");
    }

    return parts.join("\n");
}

/**
 * Convenience: search + format in one call.
 */
export async function searchAndFormat(opts: RagSearchOptions, label?: string): Promise<string> {
    const hits = await ragSearch(opts);
    return formatRagContext(hits, label);
}
