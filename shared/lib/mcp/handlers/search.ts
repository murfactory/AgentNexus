// shared/lib/mcp/handlers/search.ts
import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface SearchHit {
  content: string;
  source: string;
  object: string | null;
  type: string | null;
  line_start: number | null;
  line_end: number | null;
  origin_index: string;
  score: number;
}

const GLOBAL_INDEX = "nexus-patterns-global";

export async function searchHandler(
  ctx: McpContext,
  args: { slug?: string; query: string; topK?: number },
): Promise<SearchHit[]> {
  return withAudit(ctx, "search", { slug: args.slug, query: args.query }, async () => {
    if (args.slug && ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }

    const indices: string[] = [];
    if (args.slug) {
      const c = await getCustomerBySlug(args.slug);
      if (!c) {
        const err: any = new Error(`Kunde '${args.slug}' nicht gefunden`);
        err.code = "not_found";
        throw err;
      }
      await indexManager.ensureCustomerIndex(c.primary_index);
      indices.push(c.primary_index);
    }
    // Always query global too (but only if customer-slug is set; otherwise global only)
    try { await indexManager.ensureCustomerIndex(GLOBAL_INDEX); } catch {}
    indices.push(GLOBAL_INDEX);

    const topK = Math.min(Math.max(args.topK ?? 8, 1), 20);
    const results = await indexManager.federatedSearch(args.query, indices, {
      top: Math.ceil(topK / indices.length) + 2,
      select: [
        "content", "metadata_source", "metadata_object", "metadata_type",
        "metadata_line_start", "metadata_line_end",
      ],
    });

    return results.slice(0, topK).map((r: any) => ({
      content: r.document?.content ?? "",
      source: r.document?.metadata_source ?? "",
      object: r.document?.metadata_object ?? null,
      type: r.document?.metadata_type ?? null,
      line_start: r.document?.metadata_line_start ?? null,
      line_end: r.document?.metadata_line_end ?? null,
      origin_index: r.__origin_index ?? "",
      score: r.score ?? 0,
    }));
  }, (result) => result.length);
}
