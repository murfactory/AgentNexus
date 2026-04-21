// app/api/knowledge-base/customers/[slug]/profile/regenerate/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireCustomerAccess } from "@/shared/lib/auth/customer-access";
import {
  getCustomerBySlug,
  updateCustomerProfile,
} from "@/shared/lib/db/customers-client";
import { generateCustomerProfile } from "@/shared/lib/customers/profile-generator";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
  const access = await requireCustomerAccess(slug);
  if (!access.ok) return access.response;

  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  const result = await generateCustomerProfile({
    customerName: c.name,
    bcVersion: c.bc_version,
    primaryIndex: c.primary_index,
  });

  if (!result.profile) {
    return NextResponse.json({
      profile: null,
      reason: result.reason ?? "unknown",
      chunk_count: result.chunkCount,
    });
  }

  await updateCustomerProfile(
    slug,
    JSON.stringify(result.profile),
    result.chunkCount,
  );
  return NextResponse.json({
    profile: result.profile,
    chunk_count: result.chunkCount,
  });
}
