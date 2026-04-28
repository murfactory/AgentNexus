// shared/lib/db/feedback-reports-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export type FeedbackReportType = "bug" | "feature";
export type FeedbackReportStatus = "open" | "notified";

export interface FeedbackReportInsert {
  issueNumber: number;
  issueUrl: string;
  reportType: FeedbackReportType;
  title: string;
  reporterUserId: number | null;
  reporterEmail: string;
  reporterName: string;
}

export interface FeedbackReportRow {
  id: string;
  issue_number: number;
  issue_url: string;
  report_type: FeedbackReportType;
  title: string;
  reporter_user_id: number | null;
  reporter_email: string;
  reporter_name: string;
  status: FeedbackReportStatus;
  created_at: Date;
  closed_at: Date | null;
  notified_at: Date | null;
  notify_attempts: number;
}

export async function insertFeedbackReport(input: FeedbackReportInsert): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("issue_number", sql.Int, input.issueNumber)
    .input("issue_url", sql.NVarChar(500), input.issueUrl)
    .input("report_type", sql.NVarChar(20), input.reportType)
    .input("title", sql.NVarChar(500), input.title)
    .input("reporter_user_id", sql.Int, input.reporterUserId)
    .input("reporter_email", sql.NVarChar(320), input.reporterEmail)
    .input("reporter_name", sql.NVarChar(200), input.reporterName)
    .query(`
      INSERT INTO FeedbackReports
        (issue_number, issue_url, report_type, title,
         reporter_user_id, reporter_email, reporter_name)
      VALUES
        (@issue_number, @issue_url, @report_type, @title,
         @reporter_user_id, @reporter_email, @reporter_name)
    `);
}

export async function listOpenReports(maxAttempts = 5): Promise<FeedbackReportRow[]> {
  const pool = await getPool();
  const result = await pool.request()
    .input("max_attempts", sql.Int, maxAttempts)
    .query(`
      SELECT * FROM FeedbackReports
      WHERE status = 'open' AND notify_attempts < @max_attempts
      ORDER BY created_at ASC
    `);
  return result.recordset;
}

export async function markReportNotified(id: string, closedAt: Date): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .input("closed_at", sql.DateTime2, closedAt)
    .query(`
      UPDATE FeedbackReports
      SET status = 'notified', closed_at = @closed_at, notified_at = GETUTCDATE()
      WHERE id = @id AND status = 'open'
    `);
}

export async function bumpNotifyAttempts(id: string): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`UPDATE FeedbackReports SET notify_attempts = notify_attempts + 1 WHERE id = @id`);
}

export async function lookupUserIdByEmail(email: string): Promise<number | null> {
  const pool = await getPool();
  const result = await pool.request()
    .input("email", sql.NVarChar(255), email)
    .query(`SELECT id FROM WorkspaceUsers WHERE email = @email`);
  return result.recordset[0]?.id ?? null;
}
