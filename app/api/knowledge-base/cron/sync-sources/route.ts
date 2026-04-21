import { NextRequest, NextResponse } from "next/server";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import {
  listDueSyncJobs,
  recordSyncResult,
} from "@/shared/lib/db/customer-sources-client";
import { getConnector } from "@/shared/lib/connectors/registry";

export const runtime = "nodejs";
export const maxDuration = 300;

interface PerSourceResult {
  id: string;
  customer_slug: string;
  connector_type: string;
  status: string;
  itemsProcessed: number;
  chunksIndexed: number;
  error?: string;
}

/**
 * Cron tick for customer-source auto-sync.
 *
 * Auth: x-api-key header must match KNOWLEDGE_CRON_API_KEY. Called by
 * GitHub Actions on a schedule; no user session required because each
 * source's connector authenticates against the upstream (SharePoint, ADO, ...)
 * using its own service principal.
 *
 * Picks all enabled sources whose `last_sync_at + interval` has elapsed,
 * runs their connector, and records the outcome. Per-source failures are
 * isolated so one bad connector does not block the rest of the tick.
 */
export async function POST(req: NextRequest) {
  const apiKey = req.headers.get("x-api-key");
  const expected = process.env.KNOWLEDGE_CRON_API_KEY;
  if (!expected || apiKey !== expected) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const due = await listDueSyncJobs();
  const results: PerSourceResult[] = [];
  const errors: string[] = [];

  for (const src of due) {
    const customer = await getCustomerBySlug(src.customer_slug);
    if (!customer) {
      errors.push(`${src.id}: customer ${src.customer_slug} not found`);
      continue;
    }

    const connector = getConnector(src.connector_type);
    if (!connector.implemented) {
      await recordSyncResult(src.id, {
        status: "skipped",
        error: "connector not implemented yet",
      });
      results.push({
        id: src.id,
        customer_slug: src.customer_slug,
        connector_type: src.connector_type,
        status: "skipped",
        itemsProcessed: 0,
        chunksIndexed: 0,
        error: "connector not implemented yet",
      });
      continue;
    }

    try {
      const r = await connector.sync({
        source: src,
        primaryIndex: customer.primary_index,
        triggeredBy: "cron",
      });
      await recordSyncResult(src.id, {
        status: r.status,
        error: r.error ?? null,
        stats: {
          itemsProcessed: r.itemsProcessed,
          itemsSkipped: r.itemsSkipped,
          chunksIndexed: r.chunksIndexed,
          warnings: r.warnings ?? [],
        },
        content_hash: r.contentHash ?? null,
      });
      results.push({
        id: src.id,
        customer_slug: src.customer_slug,
        connector_type: src.connector_type,
        status: r.status,
        itemsProcessed: r.itemsProcessed,
        chunksIndexed: r.chunksIndexed,
        error: r.error,
      });
    } catch (err: any) {
      const msg = err?.message ?? "sync failed";
      await recordSyncResult(src.id, { status: "error", error: msg });
      errors.push(`${src.id}: ${msg}`);
      results.push({
        id: src.id,
        customer_slug: src.customer_slug,
        connector_type: src.connector_type,
        status: "error",
        itemsProcessed: 0,
        chunksIndexed: 0,
        error: msg,
      });
    }
  }

  return NextResponse.json({
    ok: true,
    picked: due.length,
    results,
    errors: errors.length > 0 ? errors : undefined,
    timestamp: new Date().toISOString(),
  });
}
