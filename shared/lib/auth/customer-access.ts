import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getAllowedCustomerSlugs } from "@/shared/lib/mcp/auth/scope";
import { getCustomerBySlug, type Customer } from "@/shared/lib/db/customers-client";

export interface CustomerAccessContext {
  userId: number;
  email: string;
  isAdmin: boolean;
  allowed: string[] | "*";
}

/**
 * Loads session + workspace user + allowed customer slugs.
 * Returns the context so callers can both render role-dependent UI state
 * and reuse the filter for follow-up calls without hitting the DB again.
 *
 * Admins always get "*". Non-admins follow the tile-permission rules in
 * getAllowedCustomerSlugs (customer:* or explicit customer:<slug> keys).
 */
export async function loadCustomerAccess(): Promise<
  | { ok: true; ctx: CustomerAccessContext }
  | { ok: false; response: NextResponse }
> {
  const session = await auth();
  if (!session?.user?.email) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const user = await getUserByEmail(session.user.email);
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: "User not found" }, { status: 401 }) };
  }

  const isAdmin = user.role === "admin";
  const allowed = isAdmin ? ("*" as const) : await getAllowedCustomerSlugs(user.id);

  return {
    ok: true,
    ctx: { userId: user.id, email: user.email, isAdmin, allowed },
  };
}

export function canAccessCustomer(
  ctx: CustomerAccessContext,
  slug: string,
  isShared = false,
): boolean {
  if (isShared) return true;
  if (ctx.isAdmin) return true;
  if (ctx.allowed === "*") return true;
  return ctx.allowed.includes(slug);
}

/**
 * Guard for `/api/knowledge-base/customers/[slug]/**` routes. Loads the
 * customer row up front so callers don't need a second DB hit, and
 * transparently treats shared hubs as readable by everyone with the
 * knowledge tile — write-level gating (delete etc.) stays in the route.
 *
 * Returns the access context + customer on success, or a NextResponse
 * with the proper 401/403/404 on denial.
 */
export async function requireCustomerAccess(
  slug: string,
): Promise<
  | { ok: true; ctx: CustomerAccessContext; customer: Customer }
  | { ok: false; response: NextResponse }
> {
  const loaded = await loadCustomerAccess();
  if (!loaded.ok) return loaded;

  const customer = await getCustomerBySlug(slug);
  if (!customer) {
    return {
      ok: false,
      response: NextResponse.json({ error: "not found" }, { status: 404 }),
    };
  }

  if (!canAccessCustomer(loaded.ctx, slug, customer.is_shared)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Access denied to "${slug}"` },
        { status: 403 },
      ),
    };
  }

  return { ok: true, ctx: loaded.ctx, customer };
}
