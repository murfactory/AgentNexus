import sql from "mssql";
import { getPool } from "./sql-client";

export type ConnectorType =
  | "sharepoint"
  | "teams"
  | "devops"
  | "github"
  | "manual";

export type SyncStatus = "success" | "error" | "running" | "skipped";

export interface CustomerSource {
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

export interface CustomerSourceInsert {
  customer_slug: string;
  connector_type: ConnectorType;
  source_ref: string;
  display_name?: string | null;
  config_json?: string | null;
  sync_interval_minutes?: number;
  enabled?: boolean;
  created_by?: string | null;
}

export async function listCustomerSources(slug: string): Promise<CustomerSource[]> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, slug)
    .query(`
      SELECT * FROM CustomerSources
      WHERE customer_slug = @slug
      ORDER BY created_at DESC
    `);
  return r.recordset;
}

export async function getCustomerSource(id: string): Promise<CustomerSource | null> {
  const pool = await getPool();
  const r = await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`SELECT TOP 1 * FROM CustomerSources WHERE id = @id`);
  return r.recordset[0] ?? null;
}

export async function insertCustomerSource(input: CustomerSourceInsert): Promise<CustomerSource> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, input.customer_slug)
    .input("type", sql.NVarChar, input.connector_type)
    .input("ref", sql.NVarChar, input.source_ref)
    .input("name", sql.NVarChar, input.display_name ?? null)
    .input("cfg", sql.NVarChar, input.config_json ?? null)
    .input("iv", sql.Int, input.sync_interval_minutes ?? 60)
    .input("enabled", sql.Bit, input.enabled ?? true)
    .input("by", sql.NVarChar, input.created_by ?? null)
    .query(`
      INSERT INTO CustomerSources
        (customer_slug, connector_type, source_ref, display_name,
         config_json, sync_interval_minutes, enabled, created_by)
      OUTPUT INSERTED.*
      VALUES (@slug, @type, @ref, @name, @cfg, @iv, @enabled, @by)
    `);
  return r.recordset[0];
}

export interface CustomerSourcePatch {
  display_name?: string | null;
  config_json?: string | null;
  sync_interval_minutes?: number;
  enabled?: boolean;
}

export async function updateCustomerSource(
  id: string, patch: CustomerSourcePatch
): Promise<CustomerSource | null> {
  const pool = await getPool();
  const sets: string[] = ["updated_at = GETUTCDATE()"];
  const request = pool.request().input("id", sql.UniqueIdentifier, id);

  if (patch.display_name !== undefined) {
    request.input("name", sql.NVarChar, patch.display_name);
    sets.push("display_name = @name");
  }
  if (patch.config_json !== undefined) {
    request.input("cfg", sql.NVarChar, patch.config_json);
    sets.push("config_json = @cfg");
  }
  if (patch.sync_interval_minutes !== undefined) {
    request.input("iv", sql.Int, patch.sync_interval_minutes);
    sets.push("sync_interval_minutes = @iv");
  }
  if (patch.enabled !== undefined) {
    request.input("enabled", sql.Bit, patch.enabled);
    sets.push("enabled = @enabled");
  }

  const r = await request.query(`
    UPDATE CustomerSources SET ${sets.join(", ")}
    OUTPUT INSERTED.*
    WHERE id = @id
  `);
  return r.recordset[0] ?? null;
}

export async function deleteCustomerSource(id: string): Promise<boolean> {
  const pool = await getPool();
  const r = await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`DELETE FROM CustomerSources WHERE id = @id`);
  return (r.rowsAffected[0] ?? 0) > 0;
}

export interface SyncResultPatch {
  status: SyncStatus;
  error?: string | null;
  stats?: Record<string, unknown> | null;
  content_hash?: string | null;
}

export async function recordSyncResult(id: string, result: SyncResultPatch): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .input("status", sql.NVarChar, result.status)
    .input("err", sql.NVarChar, result.error ?? null)
    .input("stats", sql.NVarChar, result.stats ? JSON.stringify(result.stats) : null)
    .input("hash", sql.NVarChar, result.content_hash ?? null)
    .query(`
      UPDATE CustomerSources
      SET last_sync_at = GETUTCDATE(),
          last_sync_status = @status,
          last_sync_error = @err,
          last_sync_stats_json = @stats,
          content_hash = COALESCE(@hash, content_hash),
          updated_at = GETUTCDATE()
      WHERE id = @id
    `);
}

export async function listDueSyncJobs(): Promise<CustomerSource[]> {
  const pool = await getPool();
  const r = await pool.request().query(`
    SELECT * FROM CustomerSources
    WHERE enabled = 1
      AND (
        last_sync_at IS NULL
        OR DATEADD(minute, sync_interval_minutes, last_sync_at) <= GETUTCDATE()
      )
      AND (last_sync_status IS NULL OR last_sync_status != 'running')
    ORDER BY last_sync_at ASC
  `);
  return r.recordset;
}
