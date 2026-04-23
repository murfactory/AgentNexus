// shared/lib/mcp/handlers/find-references.ts
//
// find_references — where is a given symbol used? Combines two lookups:
//   1. Symbol index: EventSubscribers whose target matches the symbol name
//      → deterministic, structured.
//   2. Chunk index: keyword-search for `Name(` / `Name.` patterns in code
//      → lexical, catches direct calls + field accesses.
//
// Results are deduplicated by file_path + line_start so an eventsubscriber
// caught by both paths doesn't appear twice.

import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { withAudit } from "../audit-wrapper";
import { requireCustomerIndices, escapeOData, clampTopK } from "./_code-helpers";

export type ReferenceKind = "eventsubscriber" | "call" | "text";

export interface ReferenceHit {
    /** "customer" = from symbols-<slug> / customer-<slug>; "bc_standard" = from bc-standard-symbols-<version>. */
    source: "customer" | "bc_standard";
    file_path: string;
    line_start: number | null;
    line_end: number | null;
    kind: ReferenceKind;
    snippet: string | null;
    source_symbol: { name: string; type: string } | null;
}

export interface FindReferencesResult {
    hits: ReferenceHit[];
    total: number;
    truncated: boolean;
}

export async function findReferencesHandler(
    ctx: McpContext,
    args: { slug: string; name: string; topK?: number },
): Promise<FindReferencesResult> {
    return withAudit(
        ctx,
        "find_references",
        { slug: args.slug, query: args.name },
        async () => {
            const cctx = await requireCustomerIndices(ctx, args.slug);
            const topK = clampTopK(args.topK, 20, 50);

            // Fetch one extra from each source so we can distinguish "that's
            // all there is" from "there's more we didn't return". EventSubscribers
            // are queried against both customer and BC Standard symbol indices
            // (a customer subscriber might listen to a BC Standard publisher's
            // name). Call-site lexical search is customer-chunks only — we
            // don't ship chunks for BC Standard.
            const [customerSubs, bcSubs, calls] = await Promise.all([
                findEventSubscribers(cctx.symbolsIndex, args.name, topK + 1, "customer"),
                cctx.bcStandardIndex
                    ? findEventSubscribers(cctx.bcStandardIndex, args.name, topK + 1, "bc_standard")
                    : Promise.resolve([] as ReferenceHit[]),
                findCallSites(cctx.chunkIndex, args.name, topK + 1),
            ]);
            const subs = [...customerSubs, ...bcSubs];
            const sourceHasMore =
                customerSubs.length > topK ||
                bcSubs.length > topK ||
                calls.length > topK;

            // Dedupe by (file_path, line_start). Prefer the structured
            // eventsubscriber result over a lexical hit at the same location.
            const seen = new Set<string>();
            const merged: ReferenceHit[] = [];
            let mergedCappedAtTopK = false;
            for (const h of [...subs, ...calls]) {
                const key = `${h.file_path}#${h.line_start ?? 0}`;
                if (seen.has(key)) continue;
                seen.add(key);
                if (merged.length >= topK) {
                    mergedCappedAtTopK = true;
                    break;
                }
                merged.push(h);
            }

            // Truncated only if we actually hit the result cap (cap at merge
            // OR the underlying source had an additional page). Dedup alone
            // is not truncation — the LLM wasn't going to learn anything new
            // from the duplicate.
            const truncated = mergedCappedAtTopK || sourceHasMore;
            return { hits: merged, total: merged.length, truncated };
        },
        (r) => r.hits.length,
    );
}

async function findEventSubscribers(
    symbolsIndex: string,
    name: string,
    topK: number,
    source: "customer" | "bc_standard",
): Promise<ReferenceHit[]> {
    const client = indexManager.getClient(symbolsIndex);
    const escaped = escapeOData(name);
    const filter = `symbol_type eq 'eventsubscriber' and (subscribes_event_name eq '${escaped}' or subscribes_object_name eq '${escaped}')`;
    try {
        const r = await client.search("*", {
            filter,
            top: topK,
            select: [
                "symbol_name", "symbol_type", "file_path",
                "line_start", "line_end", "signature",
                "subscribes_object_type", "subscribes_object_name", "subscribes_event_name",
            ],
        } as any);
        const out: ReferenceHit[] = [];
        for await (const hit of r.results) {
            const d: any = hit.document;
            out.push({
                source,
                file_path: d.file_path,
                line_start: d.line_start ?? null,
                line_end: d.line_end ?? null,
                kind: "eventsubscriber",
                snippet: d.signature ?? null,
                source_symbol: {
                    name: d.symbol_name,
                    type: d.symbol_type,
                },
            });
        }
        return out;
    } catch (e: any) {
        if (e?.statusCode === 404) return [];
        throw e;
    }
}

async function findCallSites(
    chunkIndex: string,
    name: string,
    topK: number,
): Promise<ReferenceHit[]> {
    const client = indexManager.getClient(chunkIndex);
    // Search for the bare name in code — follow-up clients can narrow
    // to "<name>(" call-shape by inspecting snippet.
    try {
        const r = await client.search(name, {
            searchFields: ["content"],
            searchMode: "all",
            queryType: "simple",
            top: topK,
            select: [
                "content",
                "metadata_source",
                "metadata_object",
                "metadata_type",
                "metadata_line_start",
                "metadata_line_end",
            ],
        } as any);
        const out: ReferenceHit[] = [];
        for await (const hit of r.results) {
            const d: any = hit.document;
            out.push({
                source: "customer",
                file_path: d.metadata_source ?? "",
                line_start: d.metadata_line_start ?? null,
                line_end: d.metadata_line_end ?? null,
                kind: "call",
                snippet: snippetAroundMatch(d.content ?? "", name),
                source_symbol: d.metadata_object
                    ? {
                        name: d.metadata_object,
                        type: d.metadata_type ?? "chunk",
                    }
                    : null,
            });
        }
        return out;
    } catch (e: any) {
        if (e?.statusCode === 404) return [];
        throw e;
    }
}

function snippetAroundMatch(content: string, name: string): string {
    if (!content) return "";
    const pos = content.toLowerCase().indexOf(name.toLowerCase());
    if (pos < 0) return content.slice(0, 400);
    const from = Math.max(0, pos - 120);
    const to = Math.min(content.length, pos + 280);
    const prefix = from > 0 ? "…" : "";
    const suffix = to < content.length ? "…" : "";
    return prefix + content.slice(from, to) + suffix;
}
