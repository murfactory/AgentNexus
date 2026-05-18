// shared/lib/db/audit-log-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export interface AuditLogEntry {
  userId: number | null;
  userEmail: string | null;
  transport: "mcp" | "rest";
  toolName: string;
  customerSlug: string | null;
  queryHash: string | null;
  resultCount: number | null;
  latencyMs: number;
  status: "ok" | "error" | "denied" | "rate_limit";
  errorMessage: string | null;
  // V2 columns (migration 051) — optional for backward compat
  mutationClass?: "read" | "write" | null;
  resourceType?: string | null;
  resourceIdHash?: string | null;
}

export async function writeAuditLog(entry: AuditLogEntry): Promise<void> {
  const pool = await getPool();
  try {
    await pool.request()
      .input("user_id", sql.Int, entry.userId)
      .input("user_email", sql.NVarChar, entry.userEmail)
      .input("transport", sql.NVarChar, entry.transport)
      .input("tool_name", sql.NVarChar, entry.toolName)
      .input("customer_slug", sql.NVarChar, entry.customerSlug)
      .input("query_hash", sql.NVarChar, entry.queryHash)
      .input("result_count", sql.Int, entry.resultCount)
      .input("latency_ms", sql.Int, entry.latencyMs)
      .input("status", sql.NVarChar, entry.status)
      .input("error_message", sql.NVarChar, entry.errorMessage)
      .input("mutation_class", sql.VarChar(10), entry.mutationClass ?? null)
      .input("resource_type", sql.NVarChar(50), entry.resourceType ?? null)
      .input("resource_id_hash", sql.Char(64), entry.resourceIdHash ?? null)
      .query(`
        INSERT INTO KnowledgeApiAuditLog
          (user_id, user_email, transport, tool_name, customer_slug,
           query_hash, result_count, latency_ms, status, error_message,
           mutation_class, resource_type, resource_id_hash)
        VALUES
          (@user_id, @user_email, @transport, @tool_name, @customer_slug,
           @query_hash, @result_count, @latency_ms, @status, @error_message,
           @mutation_class, @resource_type, @resource_id_hash)
      `);
  } catch (e) {
    // Audit logging must never break the request flow
    console.warn("[audit-log] write failed:", e);
  }
}
