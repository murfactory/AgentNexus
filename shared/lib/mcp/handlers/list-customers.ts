// shared/lib/mcp/handlers/list-customers.ts
import type { McpContext } from "../auth/context";
import { listCustomers } from "@/shared/lib/db/customers-client";
import { withAudit } from "../audit-wrapper";

export interface CustomerSummary {
  slug: string;
  name: string;
  bc_version: string | null;
  chunk_count?: number;
}

export async function listCustomersHandler(ctx: McpContext): Promise<CustomerSummary[]> {
  return withAudit(ctx, "list_customers", {}, async () => {
    const all = await listCustomers();
    const filtered = ctx.allowedCustomerSlugs === "*"
      ? all
      : all.filter(c => (ctx.allowedCustomerSlugs as string[]).includes(c.slug));
    return filtered.map(c => ({
      slug: c.slug, name: c.name, bc_version: c.bc_version,
    }));
  }, (result) => result.length);
}
