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
  is_shared?: boolean;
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
  is_shared: boolean;
  can_delete: boolean;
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

export type ConnectorType = "sharepoint" | "teams" | "devops" | "github" | "manual";
export type SyncStatus = "success" | "error" | "running" | "skipped";

export interface IntegrationSource {
  id: string;
  customer_slug: string;
  connector_type: ConnectorType;
  source_ref: string;
  display_name: string | null;
  config_json: string | null;
  sync_interval_minutes: number;
  enabled: boolean;
  last_sync_at: string | null;
  last_sync_status: SyncStatus | null;
  last_sync_error: string | null;
  last_sync_stats_json: string | null;
  content_hash: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string;
}

export interface ConnectorMeta {
  type: ConnectorType;
  label: string;
  description: string;
  requiresAuth: boolean;
  implemented: boolean;
}

export interface SyncResultPayload {
  status: SyncStatus;
  itemsProcessed: number;
  itemsSkipped: number;
  chunksIndexed: number;
  contentHash?: string | null;
  warnings?: string[];
  error?: string;
}

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}

export const customerApi = {
  list: (scope: "customers" | "shared" = "customers") =>
    fetch(`/api/knowledge-base/customers?scope=${scope}`)
      .then((r) => j<{ customers: CustomerSummary[]; limit: CustomerIndexLimit; isAdmin?: boolean }>(r)),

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

  remove: (slug: string) =>
    fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}`, { method: "DELETE" })
      .then((r) => j<{ ok: boolean; indexDeleted: boolean }>(r)),

  integrations: {
    list: (slug: string) =>
      fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/integrations`)
        .then((r) => j<{ sources: IntegrationSource[]; connectors: ConnectorMeta[] }>(r)),

    create: (slug: string, body: {
      connectorType: ConnectorType;
      sourceRef: string;
      displayName?: string;
      config?: Record<string, unknown>;
      syncIntervalMinutes?: number;
      enabled?: boolean;
    }) =>
      fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/integrations`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }).then((r) => j<{ source: IntegrationSource }>(r)),

    patch: (slug: string, id: string, body: Partial<{
      displayName: string;
      enabled: boolean;
      syncIntervalMinutes: number;
      config: Record<string, unknown> | null;
    }>) =>
      fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/integrations/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }).then((r) => j<{ source: IntegrationSource }>(r)),

    remove: (slug: string, id: string) =>
      fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/integrations/${id}`, {
        method: "DELETE",
      }).then((r) => j<{ ok: boolean }>(r)),

    sync: (slug: string, id: string) =>
      fetch(`/api/knowledge-base/customers/${encodeURIComponent(slug)}/integrations/${id}/sync`, {
        method: "POST",
      }).then((r) => j<{ result: SyncResultPayload }>(r)),
  },
};
