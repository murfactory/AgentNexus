// shared/lib/mcp/auth/context.ts
import { validateEntraToken } from "./validate-entra-token";
import { getUserByEmail, getTileAccessMap } from "@/shared/lib/db/workspace-client";
import { getAllowedCustomerSlugs } from "./scope";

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

  const email = claims.email ?? claims.preferred_username;
  if (!email) throw new AuthError(401, "Token has no email claim");

  const user = await getUserByEmail(email);
  if (!user) throw new AuthError(401, `User ${email} not found in workspace`);

  const tiles = await getTileAccessMap(user.id);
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
  };
}
