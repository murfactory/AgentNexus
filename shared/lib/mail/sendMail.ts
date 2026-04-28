// shared/lib/mail/sendMail.ts

export interface SendMailInput {
  to: string;
  subject: string;
  htmlBody: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtEpochMs: number;
}

let cachedToken: CachedToken | null = null;

// Refresh 60s before actual expiry to avoid races at the edge.
const REFRESH_LEEWAY_MS = 60_000;

async function fetchGraphAccessToken(): Promise<CachedToken> {
  const tenant = process.env.GRAPH_TENANT_ID;
  const clientId = process.env.GRAPH_CLIENT_ID;
  const secret = process.env.GRAPH_CLIENT_SECRET;
  if (!tenant || !clientId || !secret) {
    throw new Error("GRAPH_TENANT_ID / GRAPH_CLIENT_ID / GRAPH_CLIENT_SECRET not configured");
  }
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: secret,
    scope: "https://graph.microsoft.com/.default",
  });
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AAD token endpoint returned ${res.status}: ${text}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  return {
    accessToken: json.access_token,
    expiresAtEpochMs: Date.now() + json.expires_in * 1000,
  };
}

async function getGraphAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAtEpochMs - REFRESH_LEEWAY_MS > Date.now()) {
    return cachedToken.accessToken;
  }
  cachedToken = await fetchGraphAccessToken();
  return cachedToken.accessToken;
}

export async function sendMail(input: SendMailInput): Promise<void> {
  const sender = process.env.GRAPH_SENDER_MAIL;
  if (!sender) throw new Error("GRAPH_SENDER_MAIL not configured");
  const token = await getGraphAccessToken();
  const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`;
  const payload = {
    message: {
      subject: input.subject,
      body: { contentType: "HTML", content: input.htmlBody },
      toRecipients: [{ emailAddress: { address: input.to } }],
    },
    saveToSentItems: false,
  };
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Graph sendMail returned ${res.status}: ${text}`);
  }
}

// --- Test-only exports ---
export function __resetGraphTokenCacheForTests(): void {
  cachedToken = null;
}
export async function __getGraphAccessTokenForTests(): Promise<string> {
  return getGraphAccessToken();
}
