import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ResourceAllocation, OverbookingEntry, AllocationType } from "../types";

export interface ListFilter {
  from: string;
  to: string;
  user_ids?: number[];
  project_ids?: (string | null)[];
}

function toIsoDateString(v: unknown): string {
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}

function mapRow(r: Record<string, unknown>): ResourceAllocation {
  return {
    id: String(r.id),
    user_id: Number(r.user_id),
    project_id: r.project_id ? String(r.project_id) : null,
    allocation_type: r.allocation_type as AllocationType,
    week_start: toIsoDateString(r.week_start),
    days: Number(r.days),
    assignment_group_id: r.assignment_group_id ? String(r.assignment_group_id) : null,
    note: (r.note as string | null) ?? null,
    created_by: Number(r.created_by),
    created_at: toIsoDateString(r.created_at),
    updated_at: toIsoDateString(r.updated_at),
  };
}

export async function listAllocations(filter: ListFilter): Promise<ResourceAllocation[]> {
  const pool = await getPool();
  const req = pool
    .request()
    .input("from", sql.Date, filter.from)
    .input("to", sql.Date, filter.to);
  const clauses: string[] = ["week_start BETWEEN @from AND @to"];
  if (filter.user_ids?.length) {
    const params = filter.user_ids
      .map((id, i) => {
        req.input(`u${i}`, sql.Int, id);
        return `@u${i}`;
      })
      .join(",");
    clauses.push(`user_id IN (${params})`);
  }
  if (filter.project_ids?.length) {
    const nonNull = filter.project_ids.filter((p): p is string => p !== null);
    const allowsNull = filter.project_ids.some((p) => p === null);
    const params = nonNull
      .map((id, i) => {
        req.input(`p${i}`, sql.UniqueIdentifier, id);
        return `@p${i}`;
      })
      .join(",");
    if (params && allowsNull) clauses.push(`(project_id IN (${params}) OR project_id IS NULL)`);
    else if (params) clauses.push(`project_id IN (${params})`);
    else if (allowsNull) clauses.push(`project_id IS NULL`);
  }
  const res = await req.query(`
    SELECT id, user_id, project_id, allocation_type, week_start, days,
           assignment_group_id, note, created_by, created_at, updated_at
    FROM ResourceAllocations
    WHERE ${clauses.join(" AND ")}
    ORDER BY user_id, week_start
  `);
  return res.recordset.map(mapRow);
}

export async function computeOverbookings(from: string, to: string): Promise<OverbookingEntry[]> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("from", sql.Date, from)
    .input("to", sql.Date, to)
    .query(`
      SELECT user_id, week_start, SUM(days) AS total_days
      FROM ResourceAllocations
      WHERE week_start BETWEEN @from AND @to
      GROUP BY user_id, week_start
      HAVING SUM(days) > 5.0
    `);
  return res.recordset.map((r) => ({
    user_id: Number(r.user_id),
    week_start: toIsoDateString(r.week_start),
    total_days: Number(r.total_days),
  }));
}

export interface AssignmentCreateInput {
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  weeks: string[];
  days_per_week: number;
  note?: string;
  created_by: number;
}

export async function createAssignment(
  input: AssignmentCreateInput,
): Promise<{ group_id: string; allocation_ids: string[] }> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const groupRes = await new sql.Request(tx).query(
      `SELECT LOWER(CONVERT(varchar(36), NEWID())) AS gid`,
    );
    const groupId: string = groupRes.recordset[0].gid;
    const ids: string[] = [];
    for (const wk of input.weeks) {
      const r = await new sql.Request(tx)
        .input("uid", sql.Int, input.user_id)
        .input("pid", sql.UniqueIdentifier, input.project_id)
        .input("atype", sql.NVarChar, input.allocation_type)
        .input("wk", sql.Date, wk)
        .input("days", sql.Decimal(3, 1), input.days_per_week)
        .input("gid", sql.UniqueIdentifier, groupId)
        .input("note", sql.NVarChar, input.note ?? null)
        .input("cb", sql.Int, input.created_by)
        .query(`
          DECLARE @id UNIQUEIDENTIFIER = NEWID();
          INSERT INTO ResourceAllocations
            (id, user_id, project_id, allocation_type, week_start, days, assignment_group_id, note, created_by)
          VALUES (@id, @uid, @pid, @atype, @wk, @days, @gid, @note, @cb);
          SELECT LOWER(CONVERT(varchar(36), @id)) AS id;
        `);
      ids.push(r.recordset[0].id);
    }
    await tx.commit();
    return { group_id: groupId, allocation_ids: ids };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

export async function updateAllocation(
  id: string,
  patch: { days?: number; note?: string | null },
): Promise<void> {
  const pool = await getPool();
  const fields: string[] = [];
  const req = pool.request().input("id", sql.UniqueIdentifier, id);
  if (patch.days !== undefined) {
    fields.push("days = @days");
    req.input("days", sql.Decimal(3, 1), patch.days);
  }
  if (patch.note !== undefined) {
    fields.push("note = @note");
    req.input("note", sql.NVarChar, patch.note);
  }
  if (fields.length === 0) return;
  fields.push("updated_at = GETUTCDATE()");
  await req.query(`UPDATE ResourceAllocations SET ${fields.join(", ")} WHERE id = @id`);
}

export async function deleteAllocation(id: string): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`DELETE FROM ResourceAllocations WHERE id = @id`);
}

export async function deleteAssignmentGroup(groupId: string): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("gid", sql.UniqueIdentifier, groupId)
    .query(`DELETE FROM ResourceAllocations WHERE assignment_group_id = @gid`);
}

export async function getAllocation(id: string): Promise<ResourceAllocation | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`
      SELECT id, user_id, project_id, allocation_type, week_start, days,
             assignment_group_id, note, created_by, created_at, updated_at
      FROM ResourceAllocations WHERE id = @id
    `);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

export async function getAssignmentGroupHeader(
  groupId: string,
): Promise<{
  user_id: number;
  project_id: string | null;
  allocation_type: AllocationType;
  first_week: string;
} | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("gid", sql.UniqueIdentifier, groupId)
    .query(`
      SELECT TOP 1 user_id, project_id, allocation_type,
             (SELECT MIN(week_start) FROM ResourceAllocations WHERE assignment_group_id = @gid) AS first_week
      FROM ResourceAllocations WHERE assignment_group_id = @gid
    `);
  const row = res.recordset[0];
  if (!row) return null;
  return {
    user_id: Number(row.user_id),
    project_id: row.project_id ? String(row.project_id) : null,
    allocation_type: row.allocation_type as AllocationType,
    first_week: toIsoDateString(row.first_week),
  };
}
