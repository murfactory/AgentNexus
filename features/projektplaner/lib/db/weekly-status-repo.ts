import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProjectWeeklyStatus, TrafficLight } from "../../types";
import { insertSnapshot, type SnapshotInsertData } from "./snapshots-repo";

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
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapRow(r: Record<string, unknown>): ProjectWeeklyStatus {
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
    updated_at: toIsoDateTime(r.updated_at),
  };
}

const SELECT = `SELECT id, project_id, report_date,
                       overall_status, overall_note, schedule_status, schedule_note,
                       budget_status, budget_note, scope_status, scope_note,
                       resources_status, resources_note,
                       completed_bullets, upcoming_bullets,
                       created_by, created_at, updated_at
                FROM ProjectWeeklyStatus`;

export async function getStatus(
  projectId: string,
  reportDate: string,
): Promise<ProjectWeeklyStatus | null> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("rd", sql.Date, reportDate)
    .query(`${SELECT} WHERE project_id = @pid AND report_date = @rd`);
  return res.recordset[0] ? mapRow(res.recordset[0]) : null;
}

export async function listStatusHistory(
  projectId: string,
  limit = 10,
): Promise<ProjectWeeklyStatus[]> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .input("lim", sql.Int, limit)
    .query(`SELECT TOP (@lim) id, project_id, report_date,
                   overall_status, overall_note, schedule_status, schedule_note,
                   budget_status, budget_note, scope_status, scope_note,
                   resources_status, resources_note,
                   completed_bullets, upcoming_bullets,
                   created_by, created_at, updated_at
            FROM ProjectWeeklyStatus
            WHERE project_id = @pid
            ORDER BY report_date DESC`);
  return res.recordset.map(mapRow);
}

export interface WeeklyStatusData {
  overall_status: TrafficLight;
  overall_note?: string | null;
  schedule_status: TrafficLight;
  schedule_note?: string | null;
  budget_status: TrafficLight;
  budget_note?: string | null;
  scope_status: TrafficLight;
  scope_note?: string | null;
  resources_status: TrafficLight;
  resources_note?: string | null;
  completed_bullets: string[];
  upcoming_bullets: string[];
}

export interface UpsertResult {
  status: ProjectWeeklyStatus;
  snapshotId: number;
}

export async function upsertStatus(
  projectId: string,
  reportDate: string,
  createdBy: number,
  data: WeeklyStatusData,
): Promise<UpsertResult> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  let snapshotId: number;
  try {
    const mergeReq = new sql.Request(tx);
    await mergeReq
      .input("pid", sql.UniqueIdentifier, projectId)
      .input("rd", sql.Date, reportDate)
      .input("os", sql.NVarChar, data.overall_status)
      .input("on", sql.NVarChar, data.overall_note ?? null)
      .input("ss", sql.NVarChar, data.schedule_status)
      .input("sn", sql.NVarChar, data.schedule_note ?? null)
      .input("bs", sql.NVarChar, data.budget_status)
      .input("bn", sql.NVarChar, data.budget_note ?? null)
      .input("scs", sql.NVarChar, data.scope_status)
      .input("scn", sql.NVarChar, data.scope_note ?? null)
      .input("rs", sql.NVarChar, data.resources_status)
      .input("rn", sql.NVarChar, data.resources_note ?? null)
      .input("cb", sql.NVarChar, JSON.stringify(data.completed_bullets ?? []))
      .input("ub", sql.NVarChar, JSON.stringify(data.upcoming_bullets ?? []))
      .input("creator", sql.Int, createdBy)
      .query(`MERGE ProjectWeeklyStatus t USING (SELECT @pid pid, @rd rd) s
              ON t.project_id = s.pid AND t.report_date = s.rd
              WHEN MATCHED THEN UPDATE SET
                overall_status=@os, overall_note=@on, schedule_status=@ss, schedule_note=@sn,
                budget_status=@bs, budget_note=@bn, scope_status=@scs, scope_note=@scn,
                resources_status=@rs, resources_note=@rn,
                completed_bullets=@cb, upcoming_bullets=@ub, updated_at=GETUTCDATE()
              WHEN NOT MATCHED THEN INSERT (project_id, report_date, overall_status, overall_note, schedule_status, schedule_note,
                budget_status, budget_note, scope_status, scope_note, resources_status, resources_note,
                completed_bullets, upcoming_bullets, created_by)
                VALUES (@pid, @rd, @os, @on, @ss, @sn, @bs, @bn, @scs, @scn, @rs, @rn, @cb, @ub, @creator);`);

    const snapData: SnapshotInsertData = {
      overall_status: data.overall_status,
      overall_note: data.overall_note ?? null,
      schedule_status: data.schedule_status,
      schedule_note: data.schedule_note ?? null,
      budget_status: data.budget_status,
      budget_note: data.budget_note ?? null,
      scope_status: data.scope_status,
      scope_note: data.scope_note ?? null,
      resources_status: data.resources_status,
      resources_note: data.resources_note ?? null,
      completed_bullets: data.completed_bullets ?? [],
      upcoming_bullets: data.upcoming_bullets ?? [],
    };
    const snapReq = new sql.Request(tx);
    snapshotId = await insertSnapshot(snapReq, projectId, reportDate, createdBy, snapData);

    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }

  const saved = await getStatus(projectId, reportDate);
  if (!saved) throw new Error("Failed to load saved weekly status");
  return { status: saved, snapshotId };
}
