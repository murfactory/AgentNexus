import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireCustomerAccess } from "@/shared/lib/auth/customer-access";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import {
  listCustomerSources,
  insertCustomerSource,
  type ConnectorType,
} from "@/shared/lib/db/customer-sources-client";
import { listConnectors, getConnector } from "@/shared/lib/connectors/registry";

const VALID_TYPES: ConnectorType[] = ["sharepoint", "teams", "devops", "github", "manual"];

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const customer = await getCustomerBySlug(slug);
  if (!customer) return NextResponse.json({ error: "not found" }, { status: 404 });

  const sources = await listCustomerSources(slug);
  const connectors = listConnectors().map((c) => ({
    type: c.type,
    label: c.label,
    description: c.description,
    requiresAuth: c.requiresAuth,
    implemented: c.implemented,
  }));

  return NextResponse.json({ sources, connectors });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const session = await auth();
  const { slug } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const customer = await getCustomerBySlug(slug);
  if (!customer) return NextResponse.json({ error: "not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const { connectorType, sourceRef, displayName, config, syncIntervalMinutes, enabled } = body ?? {};

  if (!connectorType || !VALID_TYPES.includes(connectorType)) {
    return NextResponse.json({ error: "invalid connectorType" }, { status: 400 });
  }
  if (typeof sourceRef !== "string" || !sourceRef.trim()) {
    return NextResponse.json({ error: "sourceRef required" }, { status: 400 });
  }

  // Validate connector exists (throws on unknown type)
  getConnector(connectorType);

  const created = await insertCustomerSource({
    customer_slug: slug,
    connector_type: connectorType,
    source_ref: sourceRef.trim(),
    display_name: displayName ?? null,
    config_json: config ? JSON.stringify(config) : null,
    sync_interval_minutes: typeof syncIntervalMinutes === "number" ? syncIntervalMinutes : 60,
    enabled: enabled !== false,
    created_by: session?.user?.email ?? null,
  });

  return NextResponse.json({ source: created }, { status: 201 });
}
