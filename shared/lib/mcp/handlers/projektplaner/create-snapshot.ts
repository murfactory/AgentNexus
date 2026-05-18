// shared/lib/mcp/handlers/projektplaner/create-snapshot.ts
//
// Handler for projektplaner_create_snapshot.
// Freezes the current ProjectWeeklyStatus into a ProjectStatusSnapshot row,
// mirroring the "Speichern" button in the Status tab UI.
//
// Implementation:
//   1. Verify project exists.
//   2. Resolve reportDate (default: latest report_date in ProjectWeeklyStatus,
//      or today's ISO date if no status row exists yet — caller should use
//      upsertStatus before snapshotting, but we surface a clear error).
//   3. Read the existing weekly status row for that date.
//   4. Call insertSnapshot directly (standalone transaction, not via upsertStatus
//      because we don't want to overwrite the live status row).
//
// Note: PPT render is NOT triggered here — the existing app triggers PPT via a
// background route after upsertStatus. Callers who want PPT should call
// projektplaner_export_ppt separately with the returned snapshotId.

import sql from "mssql";
import { z } from "zod";
import type { McpContext } from "@/shared/lib/mcp/auth/context";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { listStatusHistory } from "@/features/projektplaner/lib/db/weekly-status-repo";
import {
  insertSnapshot,
  type SnapshotInsertData,
} from "@/features/projektplaner/lib/db/snapshots-repo";
import { getPool } from "@/shared/lib/db/sql-client";
import { McpError } from "@/shared/lib/mcp/scope/errors";

const InputSchema = z
  .object({
    projectId: z.string().uuid(),
    reportDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "ISO date YYYY-MM-DD")
      .optional(),
  })
  .strict();

export async function createSnapshot(rawInput: unknown, ctx: McpContext) {
  const input = InputSchema.parse(rawInput);

  const project = await getProject(input.projectId);
  if (!project) {
    throw new McpError("not_found", `Project ${input.projectId} not found.`);
  }

  // Resolve targetDate: use provided reportDate or fall back to the latest existing status
  let targetDate: string;
  if (input.reportDate) {
    targetDate = input.reportDate;
  } else {
    const history = await listStatusHistory(input.projectId, 1);
    if (!history.length) {
      throw new McpError(
        "precondition_failed",
        `Project ${input.projectId} has no weekly status report yet. Create one via the Projektplaner UI or provide reportDate explicitly.`,
      );
    }
    targetDate = history[0].report_date;
  }

  // Load the weekly status row for that date
  const pool = await getPool();
  const statusRes = await pool
    .request()
    .input("pid", sql.UniqueIdentifier, input.projectId)
    .input("rd", sql.Date, targetDate)
    .query(`SELECT id, overall_status, overall_note, schedule_status, schedule_note,
                   budget_status, budget_note, scope_status, scope_note,
                   resources_status, resources_note,
                   completed_bullets, upcoming_bullets
            FROM ProjectWeeklyStatus
            WHERE project_id = @pid AND report_date = @rd`);

  if (!statusRes.recordset[0]) {
    throw new McpError(
      "not_found",
      `No weekly status found for project ${input.projectId} on date ${targetDate}. Create a status report first.`,
    );
  }

  const row = statusRes.recordset[0];

  function parseBullets(v: unknown): string[] {
    if (Array.isArray(v)) return (v as unknown[]).map((x) => String(x));
    if (typeof v === "string" && v.length > 0) {
      try {
        const j = JSON.parse(v) as unknown;
        return Array.isArray(j) ? (j as unknown[]).map((x) => String(x)) : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  const snapData: SnapshotInsertData = {
    overall_status: row.overall_status as SnapshotInsertData["overall_status"],
    overall_note: (row.overall_note as string | null) ?? null,
    schedule_status: row.schedule_status as SnapshotInsertData["schedule_status"],
    schedule_note: (row.schedule_note as string | null) ?? null,
    budget_status: row.budget_status as SnapshotInsertData["budget_status"],
    budget_note: (row.budget_note as string | null) ?? null,
    scope_status: row.scope_status as SnapshotInsertData["scope_status"],
    scope_note: (row.scope_note as string | null) ?? null,
    resources_status:
      row.resources_status as SnapshotInsertData["resources_status"],
    resources_note: (row.resources_note as string | null) ?? null,
    completed_bullets: parseBullets(row.completed_bullets),
    upcoming_bullets: parseBullets(row.upcoming_bullets),
  };

  // insertSnapshot expects a sql.Request (from a transaction) — create a standalone one
  const tx = new sql.Transaction(pool);
  await tx.begin();
  let snapshotId: number;
  try {
    const req = new sql.Request(tx);
    snapshotId = await insertSnapshot(req, input.projectId, targetDate, ctx.userId, snapData);
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }

  return {
    snapshotId,
    projectId: project.id,
    projectName: project.name,
    reportDate: targetDate,
    message: `Snapshot ${snapshotId} created for ${project.name} (${targetDate}). Call projektplaner_export_ppt to generate the PPT.`,
  };
}
