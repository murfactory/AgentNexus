// shared/lib/mcp/handlers/search-code.ts
//
// search_code — keyword-style ripgrep-alike over the customer's ingested code.
// Runs full-text search on the `content` field of the chunk index, returning
// matching snippets with file + line info.
//
// This is the "I don't know the exact symbol, but I know this string appears
// somewhere" escape hatch. For semantic questions ("how does the sales flow
// work?") use the existing `search` tool; for exact-symbol lookup use
// `find_symbol`.

import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { withAudit } from "../audit-wrapper";
import { requireCustomerIndices, clampTopK } from "./_code-helpers";

export interface SearchCodeHit {
    file_path: string;
    line_start: number | null;
    line_end: number | null;
    snippet: string;
    score: number;
    object: string | null;
    chunk_type: string | null;
}

export interface SearchCodeResult {
    hits: SearchCodeHit[];
    total: number;
    truncated: boolean;
}

/** Trim a chunk to a readable snippet — LLM doesn't need the whole file. */
const SNIPPET_MAX = 600;

export async function searchCodeHandler(
    ctx: McpContext,
    args: { slug: string; query: string; topK?: number },
): Promise<SearchCodeResult> {
    return withAudit(
        ctx,
        "search_code",
        { slug: args.slug, query: args.query },
        async () => {
            const cctx = await requireCustomerIndices(ctx, args.slug);
            const topK = clampTopK(args.topK, 10, 50);
            const client = indexManager.getClient(cctx.chunkIndex);

            let results;
            try {
                // Plain keyword search over the `content` field. We avoid
                // vector search on purpose — for exact code phrase matching we
                // want lexical, not semantic, similarity.
                results = await client.search(args.query, {
                    searchFields: ["content"],
                    searchMode: "all",
                    queryType: "simple",
                    top: topK + 1,
                    select: [
                        "content",
                        "metadata_source",
                        "metadata_object",
                        "metadata_type",
                        "metadata_line_start",
                        "metadata_line_end",
                    ],
                } as any);
            } catch (e: any) {
                if (e?.statusCode === 404) {
                    return { hits: [], total: 0, truncated: false };
                }
                throw e;
            }

            const hits: SearchCodeHit[] = [];
            for await (const r of results.results) {
                if (hits.length >= topK) break;
                const d: any = r.document;
                hits.push({
                    file_path: d.metadata_source ?? "",
                    line_start: d.metadata_line_start ?? null,
                    line_end: d.metadata_line_end ?? null,
                    snippet: buildSnippet(d.content ?? "", args.query),
                    score: r.score ?? 0,
                    object: d.metadata_object ?? null,
                    chunk_type: d.metadata_type ?? null,
                });
            }
            const truncated = hits.length === topK;
            return { hits, total: hits.length, truncated };
        },
        (r) => r.hits.length,
    );
}

function buildSnippet(content: string, query: string): string {
    if (!content) return "";
    // Find the first case-insensitive occurrence of any query token so the
    // snippet is centered on useful context. Falls back to the start.
    const tokens = query.split(/\s+/).filter((t) => t.length >= 3);
    let pos = -1;
    const lower = content.toLowerCase();
    for (const t of tokens) {
        const p = lower.indexOf(t.toLowerCase());
        if (p >= 0 && (pos === -1 || p < pos)) pos = p;
    }
    const center = pos >= 0 ? pos : 0;
    const from = Math.max(0, center - SNIPPET_MAX / 3);
    const to = Math.min(content.length, from + SNIPPET_MAX);
    const prefix = from > 0 ? "…" : "";
    const suffix = to < content.length ? "…" : "";
    return prefix + content.slice(from, to) + suffix;
}
