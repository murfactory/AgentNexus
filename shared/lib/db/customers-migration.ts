// shared/lib/db/customers-migration.ts
import sql from "mssql";
import { getPool } from "./sql-client";
import { getCustomerByIndex, insertCustomer } from "./customers-client";
import { resolveUniqueSlug } from "@/shared/lib/customers/slug";

interface RepoMapEntry {
  knowledgeIndex?: string;
  repoUrl?: string;
}

export interface MigrationResult {
  scanned: number;
  created: string[]; // slugs
  skipped: string[]; // indexNames already present
}

/**
 * Idempotent: scans all DevBoardConfig.project_repo_map JSON blobs,
 * finds distinct knowledgeIndex values, creates Customer rows for any
 * that don't already exist.
 */
export async function migrateCustomersFromDevBoard(): Promise<MigrationResult> {
  const pool = await getPool();
  const r = await pool.request().query(`
    SELECT project_repo_map FROM DevBoardConfig WHERE project_repo_map IS NOT NULL
  `);

  const distinctIndices = new Set<string>();
  for (const row of r.recordset) {
    try {
      const map = typeof row.project_repo_map === "string"
        ? JSON.parse(row.project_repo_map)
        : row.project_repo_map;
      for (const entry of Object.values(map ?? {}) as RepoMapEntry[]) {
        if (entry?.knowledgeIndex) distinctIndices.add(entry.knowledgeIndex);
      }
    } catch {
      // malformed row → skip
    }
  }

  const isSlugTaken = async (s: string): Promise<boolean> => {
    const rr = await pool.request()
      .input("slug", sql.NVarChar, s)
      .query("SELECT TOP 1 1 FROM Customers WHERE slug = @slug");
    return rr.recordset.length > 0;
  };

  const created: string[] = [];
  const skipped: string[] = [];

  for (const indexName of distinctIndices) {
    const existing = await getCustomerByIndex(indexName);
    if (existing) { skipped.push(indexName); continue; }
    const slug = await resolveUniqueSlug(indexName, isSlugTaken);
    const c = await insertCustomer({ slug, name: indexName, primary_index: indexName });
    created.push(c.slug);
  }

  return { scanned: distinctIndices.size, created, skipped };
}
