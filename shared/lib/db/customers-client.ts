// shared/lib/db/customers-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export interface Customer {
  id: string;
  slug: string;
  name: string;
  primary_index: string;
  bc_version: string | null;
  color: string | null;
  sharepoint_url: string | null;
  teams_channel_id: string | null;
  notes_markdown: string | null;
  profile_json: string | null;
  profile_updated_at: string | null;
  profile_chunk_count_at_last_gen: number | null;
  is_shared: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerInsert {
  slug: string;
  name: string;
  primary_index: string;
  bc_version?: string | null;
  color?: string | null;
  sharepoint_url?: string | null;
  teams_channel_id?: string | null;
}

export type CustomerScope = "customers" | "shared" | "all";

export async function listCustomers(scope: CustomerScope = "customers"): Promise<Customer[]> {
  const pool = await getPool();
  const whereClause =
    scope === "customers" ? "WHERE is_shared = 0"
    : scope === "shared"  ? "WHERE is_shared = 1"
    : "";
  // Explicit columns: skip profile_json and notes_markdown — those are NVARCHAR(MAX)
  // and only needed on detail views, not on the list.
  const r = await pool.request().query(`
    SELECT id, slug, name, primary_index, bc_version, color,
           sharepoint_url, teams_channel_id,
           NULL AS notes_markdown, NULL AS profile_json,
           profile_updated_at, profile_chunk_count_at_last_gen,
           is_shared, created_at, updated_at
    FROM Customers
    ${whereClause}
    ORDER BY name ASC
  `);
  return r.recordset.map((row: any) => ({ ...row, is_shared: !!row.is_shared }));
}

function mapCustomer(row: any): Customer {
  return { ...row, is_shared: !!row.is_shared };
}

export async function getCustomerBySlug(slug: string): Promise<Customer | null> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, slug)
    .query(`SELECT TOP 1 * FROM Customers WHERE slug = @slug`);
  return r.recordset[0] ? mapCustomer(r.recordset[0]) : null;
}

export async function getCustomerByIndex(primaryIndex: string): Promise<Customer | null> {
  const pool = await getPool();
  const r = await pool.request()
    .input("p", sql.NVarChar, primaryIndex)
    .query(`SELECT TOP 1 * FROM Customers WHERE primary_index = @p`);
  return r.recordset[0] ?? null;
}

export async function insertCustomer(c: CustomerInsert): Promise<Customer> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, c.slug)
    .input("name", sql.NVarChar, c.name)
    .input("primary_index", sql.NVarChar, c.primary_index)
    .input("bc_version", sql.NVarChar, c.bc_version ?? null)
    .input("color", sql.NVarChar, c.color ?? null)
    .input("sharepoint_url", sql.NVarChar, c.sharepoint_url ?? null)
    .input("teams_channel_id", sql.NVarChar, c.teams_channel_id ?? null)
    .query(`
      INSERT INTO Customers (slug, name, primary_index, bc_version, color, sharepoint_url, teams_channel_id)
      OUTPUT INSERTED.*
      VALUES (@slug, @name, @primary_index, @bc_version, @color, @sharepoint_url, @teams_channel_id)
    `);
  return r.recordset[0];
}

export interface CustomerPatch {
  name?: string;
  color?: string | null;
  bc_version?: string | null;
  sharepoint_url?: string | null;
  teams_channel_id?: string | null;
}

export async function updateCustomer(slug: string, patch: CustomerPatch): Promise<Customer | null> {
  const pool = await getPool();
  const sets: string[] = ["updated_at = GETUTCDATE()"];
  const request = pool.request().input("slug", sql.NVarChar, slug);

  if (patch.name !== undefined)            { request.input("name", sql.NVarChar, patch.name);                       sets.push("name = @name"); }
  if (patch.color !== undefined)           { request.input("color", sql.NVarChar, patch.color);                     sets.push("color = @color"); }
  if (patch.bc_version !== undefined)      { request.input("bc_version", sql.NVarChar, patch.bc_version);           sets.push("bc_version = @bc_version"); }
  if (patch.sharepoint_url !== undefined)  { request.input("sharepoint_url", sql.NVarChar, patch.sharepoint_url);   sets.push("sharepoint_url = @sharepoint_url"); }
  if (patch.teams_channel_id !== undefined){ request.input("teams_channel_id", sql.NVarChar, patch.teams_channel_id); sets.push("teams_channel_id = @teams_channel_id"); }

  const r = await request.query(`
    UPDATE Customers SET ${sets.join(", ")}
    OUTPUT INSERTED.*
    WHERE slug = @slug
  `);
  return r.recordset[0] ?? null;
}

export async function updateCustomerProfile(
  slug: string, profileJson: string, chunkCountAtGen: number
): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("slug", sql.NVarChar, slug)
    .input("profile", sql.NVarChar, profileJson)
    .input("cnt", sql.Int, chunkCountAtGen)
    .query(`
      UPDATE Customers
      SET profile_json = @profile,
          profile_updated_at = GETUTCDATE(),
          profile_chunk_count_at_last_gen = @cnt,
          updated_at = GETUTCDATE()
      WHERE slug = @slug
    `);
}

export async function updateCustomerNotes(
  slug: string, notesMarkdown: string,
): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("slug", sql.NVarChar, slug)
    .input("notes", sql.NVarChar, notesMarkdown)
    .query(`
      UPDATE Customers
      SET notes_markdown = @notes,
          updated_at = GETUTCDATE()
      WHERE slug = @slug
    `);
}

export async function deleteCustomer(slug: string): Promise<boolean> {
  const pool = await getPool();
  const r = await pool.request()
    .input("slug", sql.NVarChar, slug)
    .query(`DELETE FROM Customers WHERE slug = @slug`);
  return (r.rowsAffected[0] ?? 0) > 0;
}
