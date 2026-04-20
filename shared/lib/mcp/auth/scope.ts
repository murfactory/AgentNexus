// shared/lib/mcp/auth/scope.ts
import { getTilePermissions } from "@/shared/lib/db/workspace-client";

/**
 * Returns the customer slugs this user is allowed to query.
 * - "*"         : all customers (no restriction)
 * - string[]    : only these explicit slugs
 *
 * Rules (V1):
 * - Tile `customer:*` present & enabled → all
 * - Any `customer:<slug>` tiles present & enabled → restricted to those
 * - No `customer:*` tiles at all → default all (backward-compat)
 */
export async function getAllowedCustomerSlugs(userId: number): Promise<string[] | "*"> {
  const tiles = await getTilePermissions(userId);

  if (tiles["customer:*"] === true) return "*";

  const explicit = Object.entries(tiles)
    .filter(([key, enabled]) => key.startsWith("customer:") && enabled === true)
    .map(([key]) => key.substring("customer:".length));

  if (explicit.length === 0) return "*";
  return explicit;
}
