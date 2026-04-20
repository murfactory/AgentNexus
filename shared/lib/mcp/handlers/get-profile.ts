// shared/lib/mcp/handlers/get-profile.ts
import type { McpContext } from "../auth/context";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface CustomerProfileResponse {
  slug: string;
  name: string;
  bc_version: string | null;
  profile: unknown;  // overview/bc_setup/integrations/specialties/mermaid
  notes_markdown: string | null;
  profile_updated_at: string | null;
}

export async function getProfileHandler(
  ctx: McpContext, args: { slug: string },
): Promise<CustomerProfileResponse> {
  return withAudit(ctx, "get_customer_profile", { slug: args.slug }, async () => {
    if (ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }
    const c = await getCustomerBySlug(args.slug);
    if (!c) {
      const err: any = new Error(`Kunde '${args.slug}' nicht gefunden`);
      err.code = "not_found";
      throw err;
    }
    return {
      slug: c.slug,
      name: c.name,
      bc_version: c.bc_version,
      profile: c.profile_json ? safeParse(c.profile_json) : null,
      notes_markdown: c.notes_markdown,
      profile_updated_at: c.profile_updated_at,
    };
  });
}

function safeParse(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}
