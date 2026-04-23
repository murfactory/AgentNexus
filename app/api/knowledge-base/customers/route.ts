// app/api/knowledge-base/customers/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { loadCustomerAccess, canAccessCustomer } from "@/shared/lib/auth/customer-access";
import {
  listCustomers, insertCustomer, getCustomerBySlug, getCustomerByIndex,
} from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { sanitizeSlug, resolveUniqueSlug } from "@/shared/lib/customers/slug";
import { migrateCustomersFromDevBoard } from "@/shared/lib/db/customers-migration";
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";

// Cost-/blast-radius cap. Azure Search Basic-tier allows 15 indices, S1 50.
// Configurable via MAX_CUSTOMER_INDICES env; defaults to 50 for S1 safety.
function getCustomerIndexLimit(): number {
  const raw = process.env.MAX_CUSTOMER_INDICES;
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 50;
}

export async function GET(req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const access = await loadCustomerAccess();
  if (!access.ok) return access.response;

  const url = new URL(req.url);
  const scopeParam = url.searchParams.get("scope");
  const scope: "customers" | "shared" =
    scopeParam === "shared" ? "shared" : "customers";

  // Lazy auto-migration on first call (idempotent)
  await migrateCustomersFromDevBoard().catch((e) => {
    console.warn("[customers GET] auto-migration failed:", e);
  });

  // Load customers + per-customer chunk counts + last source update
  const infos = await indexManager.listCustomerIndices();
  const allCustomers = await listCustomers(scope);
  const customers = scope === "shared"
    ? allCustomers // shared hubs are readable by every knowledge-tile user
    : allCustomers.filter((c) => canAccessCustomer(access.ctx, c.slug));

  const payload = customers.map((c) => {
    const info = infos.find((i) => i.indexName === c.primary_index);
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      primary_index: c.primary_index,
      bc_version: c.bc_version,
      color: c.color,
      sharepoint_url: c.sharepoint_url,
      teams_channel_id: c.teams_channel_id,
      profile_updated_at: c.profile_updated_at,
      chunk_count: info?.chunkCount ?? 0,
      is_shared: c.is_shared,
      created_at: c.created_at,
      updated_at: c.updated_at,
    };
  });

  const max = getCustomerIndexLimit();
  // Limit reflects real-customer count regardless of scope — that's what the
  // Azure-tier ceiling actually caps, not shared hubs.
  const realCustomerCount = scope === "customers"
    ? allCustomers.length
    : (await listCustomers("customers")).length;
  return NextResponse.json({
    customers: payload,
    limit: { current: realCustomerCount, max },
    isAdmin: access.ctx.isAdmin,
    scope,
  });
}

export async function POST(req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const body = await req.json();
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });

  // Enforce MAX_CUSTOMER_INDICES to prevent runaway Azure Search index creation.
  const limit = getCustomerIndexLimit();
  const existingCount = (await listCustomers()).length;
  if (existingCount >= limit) {
    return NextResponse.json(
      {
        error: `limit reached: ${limit} customer indices max. Bitte Azure-Tier erhöhen oder alten Kunden löschen.`,
      },
      { status: 409 },
    );
  }

  const pool = await getPool();
  const isSlugTaken = async (s: string) => {
    const r = await pool.request().input("s", sql.NVarChar, s).query(`SELECT TOP 1 1 FROM Customers WHERE slug = @s`);
    return r.recordset.length > 0;
  };

  const slug = body.slug
    ? sanitizeSlug(body.slug)
    : await resolveUniqueSlug(name, isSlugTaken);

  const primaryIndex = body.primaryIndex
    ? String(body.primaryIndex)
    : `customer-${slug}`;

  if (await getCustomerBySlug(slug)) {
    return NextResponse.json({ error: "slug already exists" }, { status: 409 });
  }
  if (await getCustomerByIndex(primaryIndex)) {
    return NextResponse.json({ error: "primary_index already taken" }, { status: 409 });
  }

  // Create Azure Search indices lazily — chunk index + companion symbols index
  // (symbols-<slug> is the deterministic code-symbol store used by
  // tool-based retrieval to prevent hallucination).
  //
  // Sequential and intentionally non-atomic: if ensureSymbolsIndex throws
  // after ensureCustomerIndex succeeded, the customer ends up with a chunk
  // index but no symbols index. This self-heals on first AL-file ingest via
  // the `ensuredSymbolsIndexes` cache in indexContent(), so no rollback /
  // retry is needed here.
  await indexManager.ensureCustomerIndex(primaryIndex);
  await indexManager.ensureSymbolsIndex(primaryIndex);

  const c = await insertCustomer({
    slug, name, primary_index: primaryIndex,
    bc_version: body.bcVersion ?? null,
    color: body.color ?? null,
    sharepoint_url: body.sharepointUrl ?? null,
    teams_channel_id: body.teamsChannelId ?? null,
  });

  return NextResponse.json({ customer: c }, { status: 201 });
}
