// app/api/knowledge-base/customers/[slug]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { requireCustomerAccess } from "@/shared/lib/auth/customer-access";
import { getCustomerBySlug, updateCustomer, deleteCustomer } from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const c = access.customer;

  return NextResponse.json({
    customer: {
      ...c,
      profile: c.profile_json ? safeJsonParse(c.profile_json) : null,
      can_delete: access.ctx.isAdmin,
    },
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const body = await req.json();
  const updated = await updateCustomer(slug, {
    name: body.name,
    color: body.color,
    bc_version: body.bcVersion,
    sharepoint_url: body.sharepointUrl,
    teams_channel_id: body.teamsChannelId,
  });
  if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ customer: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { slug } = await ctx.params;
  const customer = await getCustomerBySlug(slug);
  if (!customer) return NextResponse.json({ error: "not found" }, { status: 404 });

  // Remove Azure Search indices first so we never end up with a DB-less index
  // lingering in Azure — the reverse order would leak orphaned vectors on
  // partial failure. Missing indices are tolerated (deleteCustomerIndex /
  // deleteSymbolsIndex are idempotent), so a retry after a half-done delete
  // still succeeds. We delete the chunk index + its companion symbols index.
  let indexDeleted = false;
  let indexError: string | null = null;
  try {
    await indexManager.deleteCustomerIndex(customer.primary_index);
    await indexManager.deleteSymbolsIndex(customer.primary_index);
    indexDeleted = true;
  } catch (e: any) {
    indexError = e?.message ?? "index delete failed";
    console.error(`[DELETE customer ${slug}] index ${customer.primary_index}:`, e);
    return NextResponse.json(
      { error: `Azure-Search-Index konnte nicht gelöscht werden: ${indexError}` },
      { status: 500 },
    );
  }

  const ok = await deleteCustomer(slug);
  if (!ok) return NextResponse.json({ error: "DB delete failed", indexDeleted }, { status: 500 });
  return NextResponse.json({ ok: true, indexDeleted });
}

function safeJsonParse(s: string) {
  try { return JSON.parse(s); } catch { return null; }
}
