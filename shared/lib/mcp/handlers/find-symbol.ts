// shared/lib/mcp/handlers/find-symbol.ts
//
// find_symbol — deterministic symbol lookup against `symbols-<customer>`.
// The flagship anti-hallucination tool: instead of asking the LLM to guess
// whether a procedure / event / field exists, the tool returns exact
// File:Line locations or an empty result.

import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { withAudit } from "../audit-wrapper";
import { requireCustomerIndices, escapeOData, clampTopK, andFilter } from "./_code-helpers";

export interface FindSymbolHit {
    /** "customer" = from symbols-<slug>; "bc_standard" = from bc-standard-symbols-<version>. */
    source: "customer" | "bc_standard";
    /** Only set for bc_standard hits. */
    bc_version: string | null;
    name: string;
    type: string;
    file_path: string;
    line_start: number;
    line_end: number;
    signature: string | null;
    parent: { type: string; name: string; id?: number } | null;
    object_id: number | null;
    extends_object: string | null;
    parameters: string[] | null;
    return_type: string | null;
    access_modifier: string | null;
    event_kind: string | null;
    subscribes_to: {
        object_type?: string;
        object_name?: string;
        event_name?: string;
    } | null;
    field_id: number | null;
    data_type: string | null;
    field_class: string | null;
    calc_formula: string | null;
    table_relation: string | null;
    key_is_primary: boolean | null;
    key_fields: string[] | null;
    enum_value_id: number | null;
    dataitem_source: string | null;
    obsolete: { state?: string; reason?: string; tag?: string } | null;
}

export interface FindSymbolResult {
    results: FindSymbolHit[];
    total: number;
    truncated: boolean;
}

export async function findSymbolHandler(
    ctx: McpContext,
    args: {
        slug: string;
        name: string;
        type?: string | string[];
        parent?: string;
        includeObsolete?: boolean;
        topK?: number;
    },
): Promise<FindSymbolResult> {
    return withAudit(
        ctx,
        "find_symbol",
        { slug: args.slug, query: args.name },
        async () => {
            const cctx = await requireCustomerIndices(ctx, args.slug);
            const topK = clampTopK(args.topK, 20, 50);

            const filter = andFilter([
                `symbol_name eq '${escapeOData(args.name)}'`,
                buildTypeFilter(args.type),
                args.parent ? `parent_name eq '${escapeOData(args.parent)}'` : undefined,
                args.includeObsolete
                    ? undefined
                    : `(obsolete_state eq null or obsolete_state ne 'Removed')`,
            ]);

            // Query customer and BC Standard indices in parallel. BC
            // Standard is skipped when the customer has no bc_version set,
            // or when the target index doesn't exist (404 → empty).
            const [customerHits, bcHits] = await Promise.all([
                queryIndex(cctx.symbolsIndex, filter, topK + 1, "customer"),
                cctx.bcStandardIndex
                    ? queryIndex(cctx.bcStandardIndex, filter, topK + 1, "bc_standard")
                    : Promise.resolve([] as FindSymbolHit[]),
            ]);

            // Interleave customer-first (customer customizations almost
            // always win over standard for the same name), cap to topK.
            const merged: FindSymbolHit[] = [];
            for (const h of customerHits) {
                if (merged.length >= topK) break;
                merged.push(h);
            }
            for (const h of bcHits) {
                if (merged.length >= topK) break;
                merged.push(h);
            }
            const truncated =
                customerHits.length > topK ||
                bcHits.length > topK ||
                customerHits.length + bcHits.length > topK;

            return { results: merged, total: merged.length, truncated };
        },
        (r) => r.results.length,
    );
}

async function queryIndex(
    indexName: string,
    filter: string | undefined,
    top: number,
    source: "customer" | "bc_standard",
): Promise<FindSymbolHit[]> {
    const client = indexManager.getClient(indexName);
    try {
        const results = await client.search("*", {
            filter,
            top,
            select: [
                "symbol_name", "symbol_type", "file_path",
                "line_start", "line_end", "signature",
                "parent_type", "parent_name", "parent_id",
                "object_id", "extends_object",
                "parameters", "return_type", "access_modifier",
                "event_kind",
                "subscribes_object_type", "subscribes_object_name", "subscribes_event_name",
                "field_id", "data_type", "field_class", "calc_formula", "table_relation",
                "key_is_primary", "key_fields",
                "enum_value_id", "dataitem_source",
                "obsolete_state", "obsolete_reason", "obsolete_tag",
                "bc_version",
            ],
        } as any);
        const out: FindSymbolHit[] = [];
        for await (const r of results.results) {
            out.push(docToHit(r.document as any, source));
        }
        return out;
    } catch (e: any) {
        if (e?.statusCode === 404) return [];
        throw e;
    }
}

function buildTypeFilter(type: string | string[] | undefined): string | undefined {
    if (!type) return undefined;
    if (Array.isArray(type)) {
        if (type.length === 0) return undefined;
        const quoted = type.map((t) => `'${escapeOData(t)}'`).join(",");
        return `search.in(symbol_type, ${quoted})`;
    }
    return `symbol_type eq '${escapeOData(type)}'`;
}

function docToHit(d: any, source: "customer" | "bc_standard"): FindSymbolHit {
    return {
        source,
        bc_version: d.bc_version ?? null,
        name: d.symbol_name,
        type: d.symbol_type,
        file_path: d.file_path,
        line_start: d.line_start,
        line_end: d.line_end,
        signature: d.signature ?? null,
        parent: d.parent_name
            ? {
                type: d.parent_type,
                name: d.parent_name,
                ...(d.parent_id !== null && d.parent_id !== undefined
                    ? { id: d.parent_id }
                    : {}),
            }
            : null,
        object_id: d.object_id ?? null,
        extends_object: d.extends_object ?? null,
        parameters: d.parameters ?? null,
        return_type: d.return_type ?? null,
        access_modifier: d.access_modifier ?? null,
        event_kind: d.event_kind ?? null,
        subscribes_to:
            d.subscribes_object_type ||
            d.subscribes_object_name ||
            d.subscribes_event_name
                ? {
                    ...(d.subscribes_object_type
                        ? { object_type: d.subscribes_object_type }
                        : {}),
                    ...(d.subscribes_object_name
                        ? { object_name: d.subscribes_object_name }
                        : {}),
                    ...(d.subscribes_event_name
                        ? { event_name: d.subscribes_event_name }
                        : {}),
                }
                : null,
        field_id: d.field_id ?? null,
        data_type: d.data_type ?? null,
        field_class: d.field_class ?? null,
        calc_formula: d.calc_formula ?? null,
        table_relation: d.table_relation ?? null,
        key_is_primary: d.key_is_primary ?? null,
        key_fields: d.key_fields ?? null,
        enum_value_id: d.enum_value_id ?? null,
        dataitem_source: d.dataitem_source ?? null,
        obsolete:
            d.obsolete_state || d.obsolete_reason || d.obsolete_tag
                ? {
                    ...(d.obsolete_state ? { state: d.obsolete_state } : {}),
                    ...(d.obsolete_reason ? { reason: d.obsolete_reason } : {}),
                    ...(d.obsolete_tag ? { tag: d.obsolete_tag } : {}),
                }
                : null,
    };
}
