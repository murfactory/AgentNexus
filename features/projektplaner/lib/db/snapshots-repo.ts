import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type {
  ProjectStatusSnapshot,
  PptBlobStatus,
} from "../../types";
import type { TrafficLight } from "../../types";

function toIsoDate(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function toIsoDateTime(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function parseBullets(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x));
  if (typeof v === "string" && v.length > 0) {
    try {
      const j = JSON.parse(v);
      return Array.isArray(j) ? j.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapRow(r: Record<string, unknown>): ProjectStatusSnapshot {
  return {
    id: Number(r.id),
    project_id: String(r.project_id),
    report_date: toIsoDate(r.report_date),
    overall_status: r.overall_status as TrafficLight,
    overall_note: (r.overall_note as string | null) ?? null,
    schedule_status: r.schedule_status as TrafficLight,
    schedule_note: (r.schedule_note as string | null) ?? null,
    budget_status: r.budget_status as TrafficLight,
    budget_note: (r.budget_note as string | null) ?? null,
    scope_status: r.scope_status as TrafficLight,
    scope_note: (r.scope_note as string | null) ?? null,
    resources_status: r.resources_status as TrafficLight,
    resources_note: (r.resources_note as string | null) ?? null,
    completed_bullets: parseBullets(r.completed_bullets),
    upcoming_bullets: parseBullets(r.upcoming_bullets),
    created_by: Number(r.created_by),
    created_at: toIsoDateTime(r.created_at),
    ppt_blob_status: (r.ppt_blob_status as PptBlobStatus) ?? "pending",
    ppt_blob_path: (r.ppt_blob_path as string | null) ?? null,
    ppt_render_error: (r.ppt_render_error as string | null) ?? null,
    created_by_display_name: (r.display_name as string | null) ?? null,
  };
}

const SELECT_WITH_USER = `
  SELECT s.id, s.project_id, s.report_date,
         s.overall_status, s.overall_note,
         s.schedule_status, s.schedule_note,
         s.budget_status, s.budget_note,
         s.scope_status, s.scope_note,
         s.resources_status, s.resources_note,
         s.completed_bullets, s.upcoming_bullets,
         s.created_by, s.created_at,
         s.ppt_blob_status, s.ppt_blob_path, s.ppt_render_error,
         u.display_name
  FROM ProjectStatusSnapshots s
  LEFT JOIN WorkspaceUsers u ON u.id = s.created_by
`;

export interface SnapshotInsertData {
  overall_status: TrafficLight;
  overall_note: string | null;
  schedule_status: TrafficLight;
  schedule_note: string | null;
  budget_status: TrafficLight;
  budget_note: string | null;
  scope_status: TrafficLight;
  scope_note: string | null;
  resources_status: TrafficLight;
  resources_note: string | null;
  completed_bullets: string[];
  upcoming_bullets: string[];
}

/**
 * Insert a new immutable snapshot. Returns the new id.
 *
 * IMPORTANT: meant to be called inside an existing transaction (passed-in
 * `request` from `pool.transaction()`). For a stand-alone insert, callers can
 * create their own transaction.
 */
export async function insertSnapshot(
  request: sql.Request,
  projectId: string,
  reportDate: string,
  createdBy: number,
  data: SnapshotInsertData,
): Promise<number> {
  const res = await request
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("rd", sql.Date, reportDate)
    .input("os", sql.NVarChar, data.overall_status)
    .input("on", sql.NVarChar, data.overall_note)
    .input("ss", sql.NVarChar, data.schedule_status)
    .input("sn", sql.NVarChar, data.schedule_note)
    .input("bs", sql.NVarChar, data.budget_status)
    .input("bn", sql.NVarChar, data.budget_note)
    .input("scs", sql.NVarChar, data.scope_status)
    .input("scn", sql.NVarChar, data.scope_note)
    .input("rs", sql.NVarChar, data.resources_status)
    .input("rn", sql.NVarChar, data.resources_note)
    .input("cb", sql.NVarChar, JSON.stringify(data.completed_bullets ?? []))
    .input("ub", sql.NVarChar, JSON.stringify(data.upcoming_bullets ?? []))
    .input("creator", sql.Int, createdBy)
    .query(`INSERT INTO ProjectStatusSnapshots (
              project_id, report_date,
              overall_status, overall_note, schedule_status, schedule_note,
              budget_status, budget_note, scope_status, scope_note,
              resources_status, resources_note,
              completed_bullets, upcoming_bullets, created_by
            ) OUTPUT inserted.id
            VALUES (@pid, @rd, @os, @on, @ss, @sn, @bs, @bn, @scs, @scn, @rs, @rn, @cb, @ub, @creator)`);
  return Number(res.recordset[0].id);
}

export async function listSnapshots(
  projectId: string,
  opts: { limit?: number } = {},
): Promise<ProjectStatusSnapshot[]> {
  const pool = await getPool();
  const r = pool.request().input("pid", sql.UniqueIdentifier, projectId);
  const limit = opts.limit ? `TOP (${Number(opts.limit)})` : "";
  const res = await r.query(`SELECT ${limit} *
                             FROM (${SELECT_WITH_USER}) sub
                             WHERE project_id = @pid
                             ORDER BY report_date DESC, created_at DESC`);
  return res.recordset.map(mapRow);
}

export async function getSnapshot(
  snapshotId: number,
): Promise<ProjectStatusSnapshot | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("sid", sql.BigInt, snapshotId)
    .query(`${SELECT_WITH_USER} WHERE s.id = @sid`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

/**
 * UPDATE limited to the blob-lifecycle columns. NOT a snapshot edit.
 */
export async function updateBlobStatus(
  snapshotId: number,
  status: PptBlobStatus,
  blobPath: string | null,
  errorMessage: string | null,
): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input("sid", sql.BigInt, snapshotId)
    .input("st", sql.NVarChar, status)
    .input("bp", sql.NVarChar, blobPath)
    .input("err", sql.NVarChar, errorMessage)
    .query(`UPDATE ProjectStatusSnapshots
            SET ppt_blob_status=@st, ppt_blob_path=@bp, ppt_render_error=@err
            WHERE id=@sid`);
}
