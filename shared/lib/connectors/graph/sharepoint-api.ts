import { getGraphAppToken } from "./token";

const GRAPH = "https://graph.microsoft.com/v1.0";

async function graph<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getGraphAppToken();
  const url = path.startsWith("http") ? path : `${GRAPH}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Graph ${init.method ?? "GET"} ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

export interface ResolvedSite {
  siteId: string;
  driveId: string;
  webUrl: string;
}

/**
 * Turn a user-entered SharePoint site URL (e.g.
 * https://contoso.sharepoint.com/sites/kunde) into the stable site-id +
 * default-drive-id pair we need for the delta endpoint.
 */
export async function resolveSharePointSite(siteUrl: string): Promise<ResolvedSite> {
  let url: URL;
  try {
    url = new URL(siteUrl);
  } catch {
    throw new Error(`Invalid SharePoint URL: ${siteUrl}`);
  }
  const hostname = url.hostname;
  // /sites/kundenname — strip trailing slash, no query.
  const relativePath = url.pathname.replace(/\/$/, "") || "/";

  const site = await graph<{ id: string; webUrl: string }>(
    `/sites/${hostname}:${relativePath}`,
  );

  const drive = await graph<{ id: string }>(`/sites/${site.id}/drive`);

  return { siteId: site.id, driveId: drive.id, webUrl: site.webUrl };
}

export interface DeltaItem {
  id: string;
  name: string;
  webUrl?: string;
  file?: { mimeType?: string };
  folder?: { childCount: number };
  size?: number;
  lastModifiedDateTime?: string;
  deleted?: { state: string };
  parentReference?: { path?: string; driveId?: string };
}

export interface DeltaResponse {
  value: DeltaItem[];
  "@odata.nextLink"?: string;
  "@odata.deltaLink"?: string;
}

/**
 * Fetch a single delta page. Pass the previous @odata.deltaLink on re-sync
 * or the bare drive path on first run; chase @odata.nextLink until you hit
 * the deltaLink yourself (this helper does one hop).
 */
export async function getDriveDelta(
  driveId: string,
  cursor: string | null,
): Promise<DeltaResponse> {
  const path = cursor
    ? cursor // full https URL from a previous delta/nextLink
    : `/drives/${driveId}/root/delta`;
  return graph<DeltaResponse>(path);
}

/** Download a drive item as a Node Buffer — follows Graph's signed redirect. */
export async function downloadDriveItem(driveId: string, itemId: string): Promise<Buffer> {
  const token = await getGraphAppToken();
  const res = await fetch(`${GRAPH}/drives/${driveId}/items/${itemId}/content`, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "follow",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Graph download ${itemId} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}
