// shared/lib/mcp/handlers/get-source.ts
import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface SourceContent {
  source: string;
  content: string;
  chunk_count: number;
  truncated: boolean;
}

const MAX_BYTES = 100_000;

export async function getSourceHandler(
  ctx: McpContext,
  args: { slug: string; source: string },
): Promise<SourceContent> {
  return withAudit(ctx, "get_source", { slug: args.slug }, async () => {
    if (ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }
    const c = await getCustomerBySlug(args.slug);
    if (!c) {
      const err: any = new Error(`Kunde '${args.slug}' nicht gefunden`);
      err.code = "not_found";
      throw err;
    }

    const client = indexManager.getClient(c.primary_index);
    const escaped = args.source.replace(/'/g, "''");
    const r = await client.search("*", {
      filter: `metadata_source eq '${escaped}'`,
      top: 1000,
      orderBy: ["metadata_line_start asc"],
      select: ["content", "content_raw", "metadata_line_start"],
    });

    const chunks: Array<{ start: number | null; text: string }> = [];
    for await (const hit of r.results) {
      const d: any = hit.document;
      chunks.push({
        start: d.metadata_line_start ?? null,
        text: d.content_raw ?? d.content ?? "",
      });
    }

    if (chunks.length === 0) {
      const err: any = new Error(`Quelle '${args.source}' nicht gefunden`);
      err.code = "not_found";
      throw err;
    }

    // Assemble: sort by line_start ascending (already via orderBy), concat
    let assembled = chunks.map(c => c.text).join("\n");
    const truncated = assembled.length > MAX_BYTES;
    if (truncated) assembled = assembled.slice(0, MAX_BYTES);

    return { source: args.source, content: assembled, chunk_count: chunks.length, truncated };
  }, (result) => result.chunk_count);
}
