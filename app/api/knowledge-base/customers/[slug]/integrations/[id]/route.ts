import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireCustomerAccess } from "@/shared/lib/auth/customer-access";
import {
  getCustomerSource,
  updateCustomerSource,
  deleteCustomerSource,
} from "@/shared/lib/db/customer-sources-client";

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string; id: string }> },
) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug, id } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const src = await getCustomerSource(id);
  if (!src || src.customer_slug !== slug) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if (typeof body.displayName === "string") patch.display_name = body.displayName;
  if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
  if (typeof body.syncIntervalMinutes === "number") patch.sync_interval_minutes = body.syncIntervalMinutes;
  if (body.config !== undefined) patch.config_json = body.config ? JSON.stringify(body.config) : null;

  const updated = await updateCustomerSource(id, patch);
  return NextResponse.json({ source: updated });
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ slug: string; id: string }> },
) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug, id } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const src = await getCustomerSource(id);
  if (!src || src.customer_slug !== slug) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const ok = await deleteCustomerSource(id);
  return NextResponse.json({ ok });
}
