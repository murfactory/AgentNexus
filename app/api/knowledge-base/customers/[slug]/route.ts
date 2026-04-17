// app/api/knowledge-base/customers/[slug]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getCustomerBySlug, updateCustomer, deleteCustomer } from "@/shared/lib/db/customers-client";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  return NextResponse.json({
    customer: {
      ...c,
      profile: c.profile_json ? safeJsonParse(c.profile_json) : null,
    },
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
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
  // admin only for delete — pattern matches app/api/workspace/users/route.ts
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const currentUser = await getUserByEmail(session.user.email);
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
  }

  const { slug } = await ctx.params;
  const ok = await deleteCustomer(slug);
  if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

function safeJsonParse(s: string) {
  try { return JSON.parse(s); } catch { return null; }
}
