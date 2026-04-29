// shared/lib/db/prod-releases-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export async function getLastDeployedSha(): Promise<string | null> {
  const pool = await getPool();
  const result = await pool.request()
    .query(`SELECT TOP 1 deployed_sha FROM ProdReleases ORDER BY deployed_at DESC`);
  return result.recordset[0]?.deployed_sha ?? null;
}

export async function recordProdRelease(deployedSha: string): Promise<void> {
  const pool = await getPool();
  // Idempotent: rerunning the workflow with the same SHA must not break anything.
  await pool.request()
    .input("sha", sql.NVarChar(40), deployedSha)
    .query(`
      IF NOT EXISTS (SELECT 1 FROM ProdReleases WHERE deployed_sha = @sha)
        INSERT INTO ProdReleases (deployed_sha) VALUES (@sha)
    `);
}
