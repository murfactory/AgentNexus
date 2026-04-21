import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getAllowedCustomerSlugs } from "@/shared/lib/mcp/auth/scope";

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
): boolean {
  if (ctx.isAdmin) return true;
  if (ctx.allowed === "*") return true;
  return ctx.allowed.includes(slug);
}

/**
 * Guard for `/api/knowledge-base/customers/[slug]/**` routes — requires
 * the base knowledge tile AND explicit customer access.
 *
 * Returns the access context on success so the handler can short-circuit
 * follow-up DB calls, or a NextResponse with the proper status code on denial.
 */
export async function requireCustomerAccess(
  slug: string,
): Promise<{ ok: true; ctx: CustomerAccessContext } | { ok: false; response: NextResponse }> {
  const loaded = await loadCustomerAccess();
  if (!loaded.ok) return loaded;
  if (!canAccessCustomer(loaded.ctx, slug)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Access denied to customer "${slug}"` },
        { status: 403 },
      ),
    };
  }
  return loaded;
}
