import { NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { loadCustomerAccess } from "@/shared/lib/auth/customer-access";
import { listCustomers } from "@/shared/lib/db/customers-client";

export const runtime = "nodejs";

export async function GET() {
    const denied = await requireTileAccess("chat");
    if (denied) return denied;
    const access = await loadCustomerAccess();
    if (!access.ok) return access.response;
    const all = await listCustomers("all");
    const visible = access.ctx.isAdmin || access.ctx.allowed === "*"
        ? all
        : all.filter((c) => c.is_shared || (access.ctx.allowed as string[]).includes(c.slug));
    return NextResponse.json({
        customers: visible.map((c) => ({ slug: c.slug, name: c.name, is_shared: c.is_shared })),
    });
}
