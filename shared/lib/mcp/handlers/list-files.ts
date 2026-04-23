// shared/lib/mcp/handlers/list-files.ts
//
// list_files — enumerate all source files the symbol index knows about,
// optionally filtered by a glob-style pattern and/or object type. For each
// file we return the containing object's header (if present) + symbol count.
//
// Uses a file_path facet against `symbols-<customer>` to get the distinct
// set cheaply, then does small follow-up queries per file to enrich with
// the object-level symbol.

import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { withAudit } from "../audit-wrapper";
import {
    requireCustomerIndices,
    clampTopK,
    globToRegex,
    escapeOData,
} from "./_code-helpers";

/**
 * Known limitation (v1): for AL files containing multiple top-level objects
 * (rare in practice but legal), `object_type` / `object_id` / `object_name`
 * reflect only the first object by line. `symbol_count` still includes all
 * symbols across every object in the file.
 */

export interface FileEntry {
    file_path: string;
    symbol_count: number;
    object_type: string | null;
    object_id: number | null;
    object_name: string | null;
    extends_object: string | null;
}

export interface ListFilesResult {
    files: FileEntry[];
    total: number;
    truncated: boolean;
}

// Maximum files returned by one list_files call. File paths are small — we
// can afford a generous default.
const MAX_TOPK = 500;

export async function listFilesHandler(
    ctx: McpContext,
    args: {
        slug: string;
        pattern?: string;      // glob: "*.Table.al", "**/Sales*", "Finance/**"
        objectType?: string;   // filter by object_type symbol in that file
        topK?: number;
    },
): Promise<ListFilesResult> {
    return withAudit(
        ctx,
        "list_files",
        { slug: args.slug, query: args.pattern },
        async () => {
            const cctx = await requireCustomerIndices(ctx, args.slug);
            const topK = clampTopK(args.topK, 200, MAX_TOPK);
            const client = indexManager.getClient(cctx.symbolsIndex);

            // 1. Facet all known file paths. Count:10000 is the facet cap —
            // more than any real customer repo. If someone hits this, they
            // should narrow via pattern/type.
            let facets: Array<{ value: string; count: number }>;
            try {
                const r = await client.search("*", {
                    top: 0,
                    facets: ["file_path,count:10000"],
                });
                facets = (r.facets?.["file_path"] ?? []) as Array<{
                    value: string;
                    count: number;
                }>;
            } catch (e: any) {
                if (e?.statusCode === 404) {
                    return { files: [], total: 0, truncated: false };
                }
                throw e;
            }

            // 2. Apply glob filter client-side.
            const regex = args.pattern ? globToRegex(args.pattern) : null;
            const matchedPaths = facets
                .map((f) => ({ path: f.value, count: f.count }))
                .filter((f) => (regex ? regex.test(f.path) : true));

            // 3. Enrich matched paths with object-level info via ONE query
            // (`search.in(file_path, ...)`) instead of N per-path queries.
            // Previously this was 500 concurrent Azure Search calls on a big
            // repo; now it's always exactly 1.
            const probed = matchedPaths.slice(0, topK + 1);
            const enriched = await enrichFilesBulk(cctx.symbolsIndex, probed);

            // 4. Apply objectType filter after enrichment.
            const withTypeFilter = args.objectType
                ? enriched.filter(
                    (e) =>
                        e.object_type &&
                        e.object_type.toLowerCase() === args.objectType!.toLowerCase(),
                )
                : enriched;

            const truncated = withTypeFilter.length > topK;
            const files = truncated ? withTypeFilter.slice(0, topK) : withTypeFilter;
            return { files, total: files.length, truncated };
        },
        (r) => r.files.length,
    );
}

/**
 * Resolve object-level metadata for a batch of files in one Azure Search
 * query via `search.in`. Falls back to plain rows if the query errors.
 * AL file paths don't contain `|`, so we use it as the list separator.
 */
async function enrichFilesBulk(
    symbolsIndex: string,
    paths: Array<{ path: string; count: number }>,
): Promise<FileEntry[]> {
    const base = new Map<string, FileEntry>();
    for (const p of paths) {
        base.set(p.path, {
            file_path: p.path,
            symbol_count: p.count,
            object_type: null,
            object_id: null,
            object_name: null,
            extends_object: null,
        });
    }
    if (paths.length === 0) return [];

    const client = indexManager.getClient(symbolsIndex);
    const joined = paths.map((p) => p.path).join("|");
    // Ask for 2x so a file with two top-level objects still gets coverage.
    // Azure Search caps `top` at 1000 which is also our upper bound on
    // matched paths (clampTopK default max 500 × 2 = 1000 — right at limit).
    const top = Math.min(paths.length * 2, 1000);

    try {
        const r = await client.search("*", {
            filter: `search.in(file_path, '${escapeOData(joined)}', '|') and object_id ne null`,
            top,
            orderBy: ["file_path asc", "line_start asc"],
            select: [
                "file_path", "line_start", "symbol_type",
                "object_id", "symbol_name", "extends_object",
            ],
        } as any);
        for await (const hit of r.results) {
            const d: any = hit.document;
            const entry = base.get(d.file_path);
            // Keep only the first object per file (orderBy line_start asc).
            if (entry && entry.object_type === null) {
                entry.object_type = d.symbol_type ?? null;
                entry.object_id = d.object_id ?? null;
                entry.object_name = d.symbol_name ?? null;
                entry.extends_object = d.extends_object ?? null;
            }
        }
    } catch {
        // best-effort enrichment — unenriched entries stay with null object info
    }

    // Return in input order.
    return paths.map((p) => base.get(p.path)!);
}
