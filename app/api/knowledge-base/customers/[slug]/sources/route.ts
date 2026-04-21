// app/api/knowledge-base/customers/[slug]/sources/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireCustomerAccess } from "@/shared/lib/auth/customer-access";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  const sources = await indexManager.getIndexSourceFacets(c.primary_index);

  const now = Date.now();
  const withFreshness = sources.map((s) => {
    let freshness: "green" | "yellow" | "red" | "unknown" = "unknown";
    if (s.latestIndexedAt) {
      const ageDays = (now - new Date(s.latestIndexedAt).getTime()) / 86_400_000;
      if (ageDays < 30) freshness = "green";
      else if (ageDays < 90) freshness = "yellow";
      else freshness = "red";
    }
    return { ...s, freshness };
  });

  return NextResponse.json({ sources: withFreshness });
}
