// features/knowledge/lib/customer-api.ts
export interface CustomerSummary {
  id: string;
  slug: string;
  name: string;
  primary_index: string;
  bc_version: string | null;
  color: string | null;
  sharepoint_url: string | null;
  teams_channel_id: string | null;
  profile_updated_at: string | null;
  chunk_count: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerProfile {
  overview: string;
  bc_setup: string;
  integrations: string;
  specialties: string[];
  mermaid: string | null;
}

export interface CustomerDetail extends CustomerSummary {
  profile_json: string | null;
  profile: CustomerProfile | null;
  profile_chunk_count_at_last_gen: number | null;
  notes_markdown: string | null;
}

export interface SourceRow {
  source: string;
  chunkCount: number;
  latestIndexedAt: string | null;
  metadataType: string | null;
  freshness: "green" | "yellow" | "red" | "unknown";
}

export interface CustomerIndexLimit {
  current: number;
  max: number;
}

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}

export const customerApi = {
  list: () => fetch(`/api/knowledge-base/customers`).then((r) => j<{ customers: CustomerSummary[]; limit: CustomerIndexLimit }>(r)),

  get: (slug: string) => fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}`).then((r) => j<{ customer: CustomerDetail }>(r)),

  create: (body: { name: string; slug?: string; primaryIndex?: string; bcVersion?: string; color?: string; sharepointUrl?: string; teamsChannelId?: string }) =>
    fetch(`/api/knowledge-base/customers`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).then((r) => j<{ customer: CustomerDetail }>(r)),

  patch: (slug: string, body: Partial<{ name: string; color: string; bcVersion: string; sharepointUrl: string; teamsChannelId: string }>) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).then((r) => j<{ customer: CustomerSummary }>(r)),

  sources: (slug: string) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/sources`).then((r) => j<{ sources: SourceRow[] }>(r)),

  regenerateProfile: (slug: string) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/profile/regenerate`, { method: "POST" }).then((r) =>
      j<{ profile: CustomerProfile | null; chunk_count: number; reason?: string }>(r),
    ),

  saveNotes: (slug: string, notes: string) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/notes`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes }),
    }).then((r) => j<{ chunks_indexed: number; chunks_deleted: number }>(r)),
};
