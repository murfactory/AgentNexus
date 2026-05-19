// shared/lib/mcp/auth/context.ts
import { validateEntraToken } from "./validate-entra-token";
import { getUserByEmail, getTileAccessMap } from "@/shared/lib/db/workspace-client";
import { getAllowedCustomerSlugs } from "./scope";
import { isMcpEnabled } from "@/shared/lib/mcp/mcp-user-settings";

export interface McpContext {
  userId: number;
  userEmail: string;
  role: string;
  allowedCustomerSlugs: string[] | "*";
  hasKnowledgeTile: boolean;
  transport: "mcp" | "rest";
  /** Raw Entra bearer token forwarded from the request Authorization header.
   *  Used by DevOps handlers to construct AzureDevOpsService (OBO-style). */
  adoToken: string;
  /** Cached per-request: whether the user has MCP opt-in enabled.
   *  Populated by authenticateAndBuildContext — avoids a separate DB call in dispatchTool. */
  mcpEnabled: boolean;
  /** Cached per-request: tile-access map for this user.
   *  Keys are tile keys (e.g. "knowledge", "workspace"); value is true when enabled.
   *  Admins get all known tiles set to true.
   *  Populated by authenticateAndBuildContext — avoids per-tool DB roundtrips. */
  tileAccess: Record<string, boolean>;
}

export class AuthError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function authenticateAndBuildContext(
  authHeader: string | null,
  transport: "mcp" | "rest",
): Promise<McpContext> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AuthError(401, "Missing Bearer token");
  }
  const token = authHeader.substring("Bearer ".length).trim();

  let claims;
  try {
    claims = await validateEntraToken(token);
  } catch (e: any) {
    throw new AuthError(401, `Invalid token: ${e?.message ?? "unknown"}`);
  }

  // v2.0 tokens carry email/preferred_username; v1.0 tokens (Azure CLI default)
  // carry upn/unique_name. Accept all so MCP works from CLI-based clients too.
  const email = claims.email
    ?? claims.preferred_username
    ?? (claims as { upn?: string }).upn
    ?? (claims as { unique_name?: string }).unique_name;
  if (!email) throw new AuthError(401, "Token has no email claim");

  const user = await getUserByEmail(email);
  if (!user) throw new AuthError(401, `User ${email} not found in workspace`);

  // Fetch tile-access map and MCP opt-in status in parallel to minimize DB round-trips.
  const [tiles, mcpEnabled] = await Promise.all([
    getTileAccessMap(user.id),
    isMcpEnabled(email),
  ]);

  // Admins bypass tile restrictions — give them a synthetic all-true map
  // for all known pilot tiles so dispatchTool wildcard checks work correctly.
  const ADMIN_TILES = ["knowledge", "workspace", "devops", "resource-planner", "projektplaner", "diagram-generator", "leads", "projektscoping"] as const;
  const tileAccess: Record<string, boolean> =
    user.role === "admin"
      ? Object.fromEntries(ADMIN_TILES.map((t) => [t, true]))
      : tiles;

  const hasKnowledgeTile = user.role === "admin" || tiles["knowledge"] === true;
  if (!hasKnowledgeTile) {
    throw new AuthError(403, "knowledge tile not enabled for this user");
  }

  const allowed = user.role === "admin"
    ? "*" as const
    : await getAllowedCustomerSlugs(user.id);

  return {
    userId: user.id,
    userEmail: email,
    role: user.role,
    allowedCustomerSlugs: allowed,
    hasKnowledgeTile,
    transport,
    adoToken: token,
    mcpEnabled,
    tileAccess,
  };
}
