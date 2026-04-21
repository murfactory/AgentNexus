import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireCustomerAccess } from "@/shared/lib/auth/customer-access";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import {
  getCustomerSource,
  recordSyncResult,
} from "@/shared/lib/db/customer-sources-client";
import { getConnector } from "@/shared/lib/connectors/registry";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ slug: string; id: string }> },
) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug, id } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const customer = await getCustomerBySlug(slug);
  if (!customer) return NextResponse.json({ error: "customer not found" }, { status: 404 });

  const src = await getCustomerSource(id);
  if (!src || src.customer_slug !== slug) {
    return NextResponse.json({ error: "source not found" }, { status: 404 });
  }

  const connector = getConnector(src.connector_type);

  try {
    const result = await connector.sync({
      source: src,
      primaryIndex: customer.primary_index,
      triggeredBy: "manual",
    });

    await recordSyncResult(id, {
      status: result.status,
      error: result.error ?? null,
      stats: {
        itemsProcessed: result.itemsProcessed,
        itemsSkipped: result.itemsSkipped,
        chunksIndexed: result.chunksIndexed,
        warnings: result.warnings ?? [],
      },
      content_hash: result.contentHash ?? null,
    });

    return NextResponse.json({ result });
  } catch (err: any) {
    await recordSyncResult(id, { status: "error", error: err?.message ?? "sync failed" });
    return NextResponse.json(
      { error: err?.message ?? "sync failed" },
      { status: 500 },
    );
  }
}
