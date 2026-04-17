// app/api/knowledge-base/customers/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import {
  listCustomers, insertCustomer, getCustomerBySlug, getCustomerByIndex,
} from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { sanitizeSlug, resolveUniqueSlug } from "@/shared/lib/customers/slug";
import { migrateCustomersFromDevBoard } from "@/shared/lib/db/customers-migration";
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";

export async function GET(_req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  // Lazy auto-migration on first call (idempotent)
  await migrateCustomersFromDevBoard().catch((e) => {
    console.warn("[customers GET] auto-migration failed:", e);
  });

  // Load customers + per-customer chunk counts + last source update
  const infos = await indexManager.listCustomerIndices();
  const customers = await listCustomers();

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
      created_at: c.created_at,
      updated_at: c.updated_at,
    };
  });

  return NextResponse.json({ customers: payload });
}

export async function POST(req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const body = await req.json();
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });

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

  // Create Azure Search index lazily
  await indexManager.ensureCustomerIndex(primaryIndex);

  const c = await insertCustomer({
    slug, name, primary_index: primaryIndex,
    bc_version: body.bcVersion ?? null,
    color: body.color ?? null,
    sharepoint_url: body.sharepointUrl ?? null,
    teams_channel_id: body.teamsChannelId ?? null,
  });

  return NextResponse.json({ customer: c }, { status: 201 });
}
