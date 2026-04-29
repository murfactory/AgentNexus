// shared/lib/db/notifications-client.ts
import sql from "mssql";
import { getPool } from "./sql-client";

export interface NotificationInsert {
  userId: number;
  source: string;
  sourceId?: string | null;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
}

export interface NotificationRow {
  id: string;
  user_id: number;
  source: string;
  source_id: string | null;
  title: string;
  body: string | null;
  link_url: string | null;
  read_at: Date | null;
  created_at: Date;
}

export async function insertNotification(input: NotificationInsert): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("user_id", sql.Int, input.userId)
    .input("source", sql.NVarChar(50), input.source)
    .input("source_id", sql.NVarChar(100), input.sourceId ?? null)
    .input("title", sql.NVarChar(200), input.title)
    .input("body", sql.NVarChar(1000), input.body ?? null)
    .input("link_url", sql.NVarChar(500), input.linkUrl ?? null)
    .query(`
      INSERT INTO Notifications (user_id, source, source_id, title, body, link_url)
      VALUES (@user_id, @source, @source_id, @title, @body, @link_url)
    `);
}

export async function listUnreadForUser(userId: number, limit = 20): Promise<{ items: NotificationRow[]; unreadCount: number }> {
  const pool = await getPool();
  // Single query so unreadCount and items are read in the same snapshot — avoids
  // a race where a concurrent markNotificationRead causes badge ≠ list length.
  const result = await pool.request()
    .input("user_id", sql.Int, userId)
    .input("limit", sql.Int, limit)
    .query(`
      SELECT TOP (@limit) *, COUNT(*) OVER() AS unread_count
      FROM Notifications
      WHERE user_id = @user_id AND read_at IS NULL
      ORDER BY created_at DESC
    `);
  const rows = result.recordset as Array<NotificationRow & { unread_count: number }>;
  const unreadCount = rows.length > 0 ? rows[0].unread_count : 0;
  // Strip the window column from the items we return.
  const items: NotificationRow[] = rows.map(({ unread_count: _unread, ...rest }) => rest);
  return { items, unreadCount };
}

export async function markNotificationRead(id: string, userId: number): Promise<boolean> {
  const pool = await getPool();
  const result = await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .input("user_id", sql.Int, userId)
    .query(`
      UPDATE Notifications
      SET read_at = GETUTCDATE()
      WHERE id = @id AND user_id = @user_id AND read_at IS NULL
    `);
  return (result.rowsAffected[0] ?? 0) > 0;
}

export async function markAllNotificationsRead(userId: number): Promise<number> {
  const pool = await getPool();
  const result = await pool.request()
    .input("user_id", sql.Int, userId)
    .query(`UPDATE Notifications SET read_at = GETUTCDATE() WHERE user_id = @user_id AND read_at IS NULL`);
  return result.rowsAffected[0] ?? 0;
}

export interface ReleaseNotificationFanout {
  prNumber: number;
  title: string;
  body: string | null;
  linkUrl: string;
}

// Single-statement fan-out: 1 INSERT writes a notification for every active
// workspace user that does not already have one for this PR. The filtered
// UNIQUE index UQ_Notifications_release_user_pr makes the NOT EXISTS guard
// hard-enforced, so workflow reruns can't produce duplicates.
export async function insertReleaseNotificationsForAllUsers(
  input: ReleaseNotificationFanout,
): Promise<number> {
  const pool = await getPool();
  const result = await pool.request()
    .input("source_id", sql.NVarChar(100), String(input.prNumber))
    .input("title", sql.NVarChar(200), input.title)
    .input("body", sql.NVarChar(1000), input.body ?? null)
    .input("link_url", sql.NVarChar(500), input.linkUrl)
    .query(`
      INSERT INTO Notifications (user_id, source, source_id, title, body, link_url)
      SELECT u.id, 'release', @source_id, @title, @body, @link_url
      FROM WorkspaceUsers u
      WHERE u.is_active = 1
        AND NOT EXISTS (
          SELECT 1 FROM Notifications n
          WHERE n.user_id = u.id
            AND n.source = 'release'
            AND n.source_id = @source_id
        )
    `);
  return result.rowsAffected[0] ?? 0;
}
