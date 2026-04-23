import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProjectPhase, PhaseKey } from "../../types";

function toIsoDate(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function mapRow(r: Record<string, unknown>): ProjectPhase {
  return {
    id: Number(r.id),
    project_id: String(r.project_id),
    phase_key: r.phase_key as PhaseKey,
    start_week: toIsoDate(r.start_week),
    end_week: toIsoDate(r.end_week),
  };
}

export async function listPhases(projectId: string): Promise<ProjectPhase[]> {
  const pool = await getPool();
  const res = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, projectId)
    .query(`SELECT id, project_id, phase_key, start_week, end_week
            FROM ProjectPhases
            WHERE project_id = @pid
            ORDER BY start_week`);
  return res.recordset.map(mapRow);
}

export interface PhaseInput {
  phase_key: PhaseKey;
  start_week: string;
  end_week: string;
}

export async function replacePhases(projectId: string, phases: PhaseInput[]): Promise<void> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const del = new sql.Request(tx).input("pid", sql.UniqueIdentifier, projectId);
    if (phases.length) {
      const params = phases
        .map((p, i) => {
          del.input(`k${i}`, sql.NVarChar, p.phase_key);
          return `@k${i}`;
        })
        .join(",");
      await del.query(
        `DELETE FROM ProjectPhases WHERE project_id = @pid AND phase_key NOT IN (${params})`,
      );
    } else {
      await del.query(`DELETE FROM ProjectPhases WHERE project_id = @pid`);
    }
    for (const p of phases) {
      await new sql.Request(tx)
        .input("pid", sql.UniqueIdentifier, projectId)
        .input("k", sql.NVarChar, p.phase_key)
        .input("sw", sql.Date, p.start_week)
        .input("ew", sql.Date, p.end_week)
        .query(`MERGE ProjectPhases t
                USING (SELECT @pid pid, @k k) s
                ON t.project_id = s.pid AND t.phase_key = s.k
                WHEN MATCHED THEN UPDATE SET start_week = @sw, end_week = @ew
                WHEN NOT MATCHED THEN INSERT (project_id, phase_key, start_week, end_week)
                  VALUES (@pid, @k, @sw, @ew);`);
    }
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}
