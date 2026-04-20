// shared/lib/mcp/auth/validate-entra-token.ts
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

const TENANT_ID = process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID
  ?? process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER?.match(/v2\.0\/([^/]+)/)?.[1]
  ?? null;

const AUDIENCE = process.env.MCP_ENTRA_AUDIENCE ?? process.env.AUTH_MICROSOFT_ENTRA_ID_ID;

const JWKS_URL = TENANT_ID
  ? `https://login.microsoftonline.com/${TENANT_ID}/discovery/v2.0/keys`
  : null;

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export interface EntraTokenClaims extends JWTPayload {
  oid?: string;         // Entra Object-ID (stable user identifier)
  preferred_username?: string;
  email?: string;
  tid?: string;         // Tenant-ID
  name?: string;
}

export async function validateEntraToken(bearer: string): Promise<EntraTokenClaims> {
  if (!JWKS_URL || !AUDIENCE) {
    throw new Error("MCP auth not configured: AUTH_MICROSOFT_ENTRA_ID_TENANT_ID or MCP_ENTRA_AUDIENCE missing");
  }
  if (!jwks) jwks = createRemoteJWKSet(new URL(JWKS_URL));

  const { payload } = await jwtVerify(bearer, jwks, {
    audience: AUDIENCE,
    issuer: [
      `https://login.microsoftonline.com/${TENANT_ID}/v2.0`,
      `https://sts.windows.net/${TENANT_ID}/`,
    ],
  });

  if (!payload.oid || typeof payload.oid !== "string") {
    throw new Error("Token missing 'oid' claim");
  }
  return payload as EntraTokenClaims;
}
