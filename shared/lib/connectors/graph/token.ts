/**
 * Microsoft Graph App-Only token cache for the SharePoint connector.
 *
 * Uses the OAuth2 client-credentials flow against Entra ID and caches the
 * resulting token until ~60s before expiry, so a cron tick that touches
 * many sources doesn't hammer /oauth2/v2.0/token on every call.
 */

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

let cache: CachedToken | null = null;

export async function getGraphAppToken(): Promise<string> {
  const tenantId = process.env.SHAREPOINT_TENANT_ID ?? process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID;
  const clientId = process.env.SHAREPOINT_CLIENT_ID;
  const clientSecret = process.env.SHAREPOINT_CLIENT_SECRET;

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      "SharePoint Graph credentials missing. Set SHAREPOINT_TENANT_ID (or fall back to AUTH_MICROSOFT_ENTRA_ID_TENANT_ID), SHAREPOINT_CLIENT_ID and SHAREPOINT_CLIENT_SECRET.",
    );
  }

  if (cache && cache.expiresAt - 60_000 > Date.now()) {
    return cache.accessToken;
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });

  const res = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Graph token request failed (${res.status}): ${text.slice(0, 400)}`);
  }

  const json = (await res.json()) as { access_token: string; expires_in: number };
  cache = {
    accessToken: json.access_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
  return cache.accessToken;
}

/** Visible for tests / manual invalidation in admin endpoints. */
export function resetGraphTokenCache(): void {
  cache = null;
}
