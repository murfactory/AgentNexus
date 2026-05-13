import sql from 'mssql';
import { getPool, withRlsContext } from './sql-client';

// =============================================
// TODOS
// =============================================

export interface WorkspaceTodo {
    id: number;
    user_id: string;
    title: string;
    completed: boolean;
    due_date?: string;
    visibility: 'personal' | 'shared';
    project_id?: string;
    created_at: string;
}

// Note: WorkspaceTodos has an RLS policy (migration 004). All reads + writes
// must run inside `withRlsContext(userId, ...)` so `SESSION_CONTEXT('user_email')`
// is set on the same physical connection as the query — otherwise the BLOCK
// PREDICATE rejects INSERTs and the FILTER PREDICATE hides every row.
export async function getTodos(userId: string, includeShared: boolean = true): Promise<WorkspaceTodo[]> {
    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .query(`
                SELECT * FROM WorkspaceTodos
                WHERE user_id = @userId ${includeShared ? "OR visibility = 'shared'" : ''}
                ORDER BY created_at DESC
            `);
        return result.recordset;
    });
}

export async function addTodo(userId: string, title: string, dueDate?: string, visibility: string = 'personal', projectId?: string) {
    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .input('title', sql.NVarChar, title)
            .input('dueDate', sql.Date, dueDate || null)
            .input('visibility', sql.NVarChar, visibility)
            .input('projectId', sql.UniqueIdentifier, projectId || null)
            .query(`
                INSERT INTO WorkspaceTodos (user_id, title, due_date, visibility, project_id)
                OUTPUT INSERTED.*
                VALUES (@userId, @title, @dueDate, @visibility, @projectId)
            `);
        return result.recordset[0];
    });
}

export async function toggleTodo(id: number, completed: boolean, userId: string) {
    await withRlsContext(userId, async (req) => {
        await req()
            .input('id', sql.Int, id)
            .input('completed', sql.Bit, completed)
            .query('UPDATE WorkspaceTodos SET completed = @completed WHERE id = @id');
    });
}

export async function updateTodo(id: number, title: string, dueDate: string | undefined, visibility: string | undefined, userId: string) {
    await withRlsContext(userId, async (req) => {
        await req()
            .input('id', sql.Int, id)
            .input('title', sql.NVarChar, title)
            .input('dueDate', sql.Date, dueDate || null)
            .input('visibility', sql.NVarChar, visibility || 'personal')
            .query('UPDATE WorkspaceTodos SET title = @title, due_date = @dueDate, visibility = @visibility WHERE id = @id');
    });
}

export async function deleteTodo(id: number, userId: string) {
    await withRlsContext(userId, async (req) => {
        await req()
            .input('id', sql.Int, id)
            .input('userId', sql.NVarChar, userId)
            .query("DELETE FROM WorkspaceTodos WHERE id = @id AND (user_id = @userId OR visibility = 'shared')");
    });
}

// =============================================
// NOTES
// =============================================

export interface WorkspaceNote {
    id: number;
    user_id: string;
    title: string;
    content: string;
    visibility: 'personal' | 'shared';
    created_at: string;
    updated_at: string;
}

// Note: WorkspaceNotes has an RLS policy — see comment on getTodos above.
export async function getNotes(userId: string, includeShared: boolean = true): Promise<WorkspaceNote[]> {
    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .query(`
                SELECT * FROM WorkspaceNotes
                WHERE user_id = @userId ${includeShared ? "OR visibility = 'shared'" : ''}
                ORDER BY updated_at DESC
            `);
        return result.recordset;
    });
}

export async function saveNote(userId: string, id: number | null, title: string, content: string, visibility: string = 'personal') {
    return withRlsContext(userId, async (req) => {
        if (id) {
            await req()
                .input('id', sql.Int, id)
                .input('title', sql.NVarChar, title)
                .input('content', sql.NVarChar, content)
                .input('visibility', sql.NVarChar, visibility)
                .query('UPDATE WorkspaceNotes SET title = @title, content = @content, visibility = @visibility, updated_at = GETUTCDATE() WHERE id = @id');
            return { id };
        }
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .input('title', sql.NVarChar, title)
            .input('content', sql.NVarChar, content)
            .input('visibility', sql.NVarChar, visibility)
            .query(`
                INSERT INTO WorkspaceNotes (user_id, title, content, visibility)
                OUTPUT INSERTED.*
                VALUES (@userId, @title, @content, @visibility)
            `);
        return result.recordset[0];
    });
}

export async function deleteNote(id: number, userId: string) {
    await withRlsContext(userId, async (req) => {
        await req()
            .input('id', sql.Int, id)
            .input('userId', sql.NVarChar, userId)
            .query("DELETE FROM WorkspaceNotes WHERE id = @id AND (user_id = @userId OR visibility = 'shared')");
    });
}

// =============================================
// PROJECTS (unified — UUID PK, shared with Projektplaner + Resource Planner)
// =============================================

export interface WorkspaceProject {
    id: string;
    name: string;
    description?: string;
    is_internal: boolean;
    budget_hours: number;
    budget_amount: number;
    created_by: string;  // Derived from manager's email for UI compat (may be empty)
    created_at: string;
}

function mapProjectRow(r: any): WorkspaceProject {
    return {
        id: String(r.id),
        name: r.name,
        description: r.description ?? undefined,
        is_internal: !!r.is_internal,
        budget_hours: r.budget_hours != null ? Number(r.budget_hours) : 0,
        budget_amount: r.budget_amount != null ? Number(r.budget_amount) : 0,
        created_by: r.manager_email ?? '',
        created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at ?? ''),
    };
}

export async function getProjects(): Promise<WorkspaceProject[]> {
    const pool = await getPool();
    const result = await pool.request().query(`
        SELECT p.id, p.name, p.description, p.is_internal, p.budget_hours, p.budget_amount,
               p.created_at, u.email AS manager_email
        FROM Projects p
        LEFT JOIN WorkspaceUsers u ON u.id = p.manager_id
        ORDER BY p.name ASC
    `);
    return result.recordset.map(mapProjectRow);
}

export async function addProject(createdBy: string, name: string, description?: string, isInternal: boolean = false, budgetHours: number = 0, budgetAmount: number = 0): Promise<WorkspaceProject> {
    const pool = await getPool();
    // Resolve the creator's WorkspaceUsers.id so Projects.manager_id gets set.
    // We silently tolerate missing users (manager_id stays NULL) — the email string
    // itself isn't stored because the unified Projects table has no created_by column.
    const userLookup = await pool.request()
        .input('email', sql.NVarChar, createdBy)
        .query('SELECT TOP 1 id FROM WorkspaceUsers WHERE email = @email');
    const managerId: number | null = userLookup.recordset[0]?.id ?? null;

    const result = await pool.request()
        .input('name', sql.NVarChar, name)
        .input('description', sql.NVarChar, description || null)
        .input('isInternal', sql.Bit, isInternal ? 1 : 0)
        .input('budgetHours', sql.Int, Math.round(budgetHours) || 0)
        .input('budgetAmount', sql.Decimal(18, 2), budgetAmount || 0)
        .input('managerId', sql.Int, managerId)
        .query(`
            INSERT INTO Projects (name, description, is_internal, budget_hours, budget_amount, manager_id, status)
            OUTPUT INSERTED.id, INSERTED.name, INSERTED.description, INSERTED.is_internal,
                   INSERTED.budget_hours, INSERTED.budget_amount, INSERTED.manager_id, INSERTED.created_at
            VALUES (@name, @description, @isInternal, @budgetHours, @budgetAmount, @managerId, 'active')
        `);
    const row = result.recordset[0];
    return mapProjectRow({ ...row, manager_email: createdBy });
}

export async function updateProject(id: string, name: string, description?: string, isInternal: boolean = false, budgetHours: number = 0, budgetAmount: number = 0) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .input('name', sql.NVarChar, name)
        .input('description', sql.NVarChar, description || null)
        .input('isInternal', sql.Bit, isInternal ? 1 : 0)
        .input('budgetHours', sql.Int, Math.round(budgetHours) || 0)
        .input('budgetAmount', sql.Decimal(18, 2), budgetAmount || 0)
        .query(`
            UPDATE Projects
            SET name = @name, description = @description, is_internal = @isInternal,
                budget_hours = @budgetHours, budget_amount = @budgetAmount,
                updated_at = GETUTCDATE()
            WHERE id = @id
        `);
}

export async function deleteProject(id: string) {
    const pool = await getPool();
    // CASCADE delete handles work packages, features, capacity plans via FK.
    // Todos and Notes get project_id = NULL (SET NULL).
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('DELETE FROM Projects WHERE id = @id');
}

// =============================================
// WORK PACKAGES
// =============================================

export interface WorkspaceWorkPackage {
    id: number;
    project_id: string;
    name: string;
    code?: string;
    is_billable: boolean;
}

export async function getWorkPackages(projectId: string): Promise<WorkspaceWorkPackage[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('projectId', sql.UniqueIdentifier, projectId)
        .query('SELECT * FROM WorkspaceWorkPackages WHERE project_id = @projectId ORDER BY name ASC');
    return result.recordset;
}

export async function addWorkPackage(projectId: string, name: string, code?: string, isBillable: boolean = true) {
    const pool = await getPool();
    const result = await pool.request()
        .input('projectId', sql.UniqueIdentifier, projectId)
        .input('name', sql.NVarChar, name)
        .input('code', sql.NVarChar, code || null)
        .input('isBillable', sql.Bit, isBillable)
        .query(`
            INSERT INTO WorkspaceWorkPackages (project_id, name, code, is_billable)
            OUTPUT INSERTED.*
            VALUES (@projectId, @name, @code, @isBillable)
        `);
    return result.recordset[0];
}

export async function updateWorkPackage(id: number, name: string, code?: string, isBillable: boolean = true) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('name', sql.NVarChar, name)
        .input('code', sql.NVarChar, code || null)
        .input('isBillable', sql.Bit, isBillable)
        .query('UPDATE WorkspaceWorkPackages SET name = @name, code = @code, is_billable = @isBillable WHERE id = @id');
}

export async function deleteWorkPackage(id: number) {
    const pool = await getPool();
    // SET NULL on time entries via FK
    await pool.request()
        .input('id', sql.Int, id)
        .query('DELETE FROM WorkspaceWorkPackages WHERE id = @id');
}

// =============================================
// TIME ENTRIES
// =============================================

export interface WorkspaceTimeEntry {
    id: number;
    user_id: string;
    work_package_id?: number;
    feature_id?: number;
    description?: string;
    start_time: string;
    end_time?: string;
    duration_minutes?: number;
    ons?: string;
    internal_note?: string;
    hauptleistung: boolean;
    // Joined fields
    work_package_name?: string;
    wp_is_billable?: boolean;
    project_name?: string;
    p_is_internal?: boolean;
    feature_name?: string;
    feature_budget_hours?: number;
    feature_used_hours?: number;
}

// Note: WorkspaceTimeEntries has an RLS policy — see comment on getTodos above.
export async function getTimeEntries(userId: string): Promise<WorkspaceTimeEntry[]> {
    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .query(`
                SELECT
                    te.*,
                    wp.name AS work_package_name,
                    wp.is_billable AS wp_is_billable,
                    p.name AS project_name,
                    p.is_internal AS p_is_internal,
                    f.name AS feature_name,
                    f.budget_hours AS feature_budget_hours,
                    COALESCE((
                        SELECT SUM(te2.duration_minutes) / 60.0
                        FROM WorkspaceTimeEntries te2
                        WHERE te2.feature_id = te.feature_id AND te2.duration_minutes IS NOT NULL
                    ), 0) AS feature_used_hours
                FROM WorkspaceTimeEntries te
                LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
                LEFT JOIN Projects p ON wp.project_id = p.id
                LEFT JOIN WorkspaceFeatures f ON te.feature_id = f.id
                WHERE te.user_id = @userId
                ORDER BY te.start_time DESC
            `);
        return result.recordset;
    });
}

export async function getTimeEntriesForWeek(userId: string, weekOffset: number = 0): Promise<WorkspaceTimeEntry[]> {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset + (weekOffset * 7));
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .input('start', sql.DateTime2, monday)
            .input('end', sql.DateTime2, sunday)
            .query(`
                SELECT
                    te.*,
                    wp.name AS work_package_name,
                    wp.is_billable AS wp_is_billable,
                    p.name AS project_name,
                    p.is_internal AS p_is_internal,
                    f.name AS feature_name,
                    f.budget_hours AS feature_budget_hours,
                    COALESCE((
                        SELECT SUM(te2.duration_minutes) / 60.0
                        FROM WorkspaceTimeEntries te2
                        WHERE te2.feature_id = te.feature_id AND te2.duration_minutes IS NOT NULL
                    ), 0) AS feature_used_hours
                FROM WorkspaceTimeEntries te
                LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
                LEFT JOIN Projects p ON wp.project_id = p.id
                LEFT JOIN WorkspaceFeatures f ON te.feature_id = f.id
                WHERE te.user_id = @userId AND te.start_time >= @start AND te.start_time <= @end
                ORDER BY te.start_time DESC
            `);
        return result.recordset;
    });
}

export async function getTimeEntriesForMonth(userId: string, monthOffset: number = 0): Promise<WorkspaceTimeEntry[]> {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + monthOffset + 1, 0, 23, 59, 59, 999);

    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .input('start', sql.DateTime2, firstDay)
            .input('end', sql.DateTime2, lastDay)
            .query(`
                SELECT
                    te.*,
                    wp.name AS work_package_name,
                    wp.is_billable AS wp_is_billable,
                    p.name AS project_name,
                    p.is_internal AS p_is_internal,
                    f.name AS feature_name,
                    f.budget_hours AS feature_budget_hours,
                    COALESCE((
                        SELECT SUM(te2.duration_minutes) / 60.0
                        FROM WorkspaceTimeEntries te2
                        WHERE te2.feature_id = te.feature_id AND te2.duration_minutes IS NOT NULL
                    ), 0) AS feature_used_hours
                FROM WorkspaceTimeEntries te
                LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
                LEFT JOIN Projects p ON wp.project_id = p.id
                LEFT JOIN WorkspaceFeatures f ON te.feature_id = f.id
                WHERE te.user_id = @userId AND te.start_time >= @start AND te.start_time <= @end
                ORDER BY te.start_time DESC
            `);
        return result.recordset;
    });
}

export async function startTimeEntry(userId: string, description: string, workPackageId?: number, ons?: string, internalNote?: string, hauptleistung: boolean = false, featureId?: number) {
    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .input('description', sql.NVarChar, description)
            .input('workPackageId', sql.Int, workPackageId || null)
            .input('featureId', sql.Int, featureId || null)
            .input('startTime', sql.DateTime2, new Date())
            .input('ons', sql.NVarChar, ons || null)
            .input('internalNote', sql.NVarChar, internalNote || null)
            .input('hauptleistung', sql.Bit, hauptleistung)
            .query(`
                INSERT INTO WorkspaceTimeEntries (user_id, description, work_package_id, feature_id, start_time, ons, internal_note, hauptleistung)
                OUTPUT INSERTED.*
                VALUES (@userId, @description, @workPackageId, @featureId, @startTime, @ons, @internalNote, @hauptleistung)
            `);
        return result.recordset[0];
    });
}

export async function stopTimeEntry(id: number, userId: string, description?: string, ons?: string, internalNote?: string, hauptleistung: boolean = false) {
    return withRlsContext(userId, async (req) => {
        // Get start time
        const entry = await req()
            .input('id', sql.Int, id)
            .input('userId', sql.NVarChar, userId)
            .query('SELECT start_time FROM WorkspaceTimeEntries WHERE id = @id AND user_id = @userId');

        if (!entry.recordset[0]) return null;

        const start = new Date(entry.recordset[0].start_time);
        const end = new Date();
        const diffMinutes = (end.getTime() - start.getTime()) / 60000;
        const roundedDuration = Math.max(15, Math.ceil(diffMinutes / 15) * 15);

        await req()
            .input('id', sql.Int, id)
            .input('endTime', sql.DateTime2, end)
            .input('duration', sql.Int, roundedDuration)
            .input('description', sql.NVarChar, description || null)
            .input('ons', sql.NVarChar, ons || null)
            .input('internalNote', sql.NVarChar, internalNote || null)
            .input('hauptleistung', sql.Bit, hauptleistung)
            .query(`
                UPDATE WorkspaceTimeEntries
                SET end_time = @endTime, duration_minutes = @duration, description = @description,
                    ons = @ons, internal_note = @internalNote, hauptleistung = @hauptleistung
                WHERE id = @id
            `);
        return { id, duration: roundedDuration };
    });
}

export async function addManualTimeEntry(userId: string, description: string, workPackageId: number, startTime: string, durationMinutes: number, ons?: string, internalNote?: string, hauptleistung: boolean = false, featureId?: number) {
    const start = new Date(startTime);
    const end = new Date(start.getTime() + durationMinutes * 60000);

    return withRlsContext(userId, async (req) => {
        const result = await req()
            .input('userId', sql.NVarChar, userId)
            .input('description', sql.NVarChar, description)
            .input('workPackageId', sql.Int, workPackageId)
            .input('featureId', sql.Int, featureId || null)
            .input('startTime', sql.DateTime2, start)
            .input('endTime', sql.DateTime2, end)
            .input('duration', sql.Int, durationMinutes)
            .input('ons', sql.NVarChar, ons || null)
            .input('internalNote', sql.NVarChar, internalNote || null)
            .input('hauptleistung', sql.Bit, hauptleistung)
            .query(`
                INSERT INTO WorkspaceTimeEntries (user_id, description, work_package_id, feature_id, start_time, end_time, duration_minutes, ons, internal_note, hauptleistung)
                OUTPUT INSERTED.*
                VALUES (@userId, @description, @workPackageId, @featureId, @startTime, @endTime, @duration, @ons, @internalNote, @hauptleistung)
            `);
        return result.recordset[0];
    });
}

export async function updateTimeEntry(id: number, userId: string, description: string, ons: string, internalNote: string, hauptleistung: boolean) {
    await withRlsContext(userId, async (req) => {
        await req()
            .input('id', sql.Int, id)
            .input('userId', sql.NVarChar, userId)
            .input('description', sql.NVarChar, description)
            .input('ons', sql.NVarChar, ons)
            .input('internalNote', sql.NVarChar, internalNote)
            .input('hauptleistung', sql.Bit, hauptleistung)
            .query(`
                UPDATE WorkspaceTimeEntries
                SET description = @description, ons = @ons, internal_note = @internalNote, hauptleistung = @hauptleistung
                WHERE id = @id AND user_id = @userId
            `);
    });
}

export async function deleteTimeEntry(id: number, userId: string) {
    await withRlsContext(userId, async (req) => {
        await req()
            .input('id', sql.Int, id)
            .input('userId', sql.NVarChar, userId)
            .query('DELETE FROM WorkspaceTimeEntries WHERE id = @id AND user_id = @userId');
    });
}

// =============================================
// BUDGET HELPERS
// =============================================

export async function getProjectBudgetUsage(projectId: string): Promise<{ total_hours: number; total_entries: number }> {
    const pool = await getPool();
    const result = await pool.request()
        .input('projectId', sql.UniqueIdentifier, projectId)
        .query(`
            SELECT
                COALESCE(SUM(te.duration_minutes), 0) / 60.0 AS total_hours,
                COUNT(te.id) AS total_entries
            FROM WorkspaceTimeEntries te
            JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            WHERE wp.project_id = @projectId AND te.duration_minutes IS NOT NULL
        `);
    return result.recordset[0];
}

// =============================================
// FEATURES (mit Budget-Tracking)
// =============================================

export interface WorkspaceFeature {
    id: number;
    project_id: string;
    work_package_id: number;
    name: string;
    description?: string;
    budget_hours: number;
    deadline?: string;
    devops_work_item_id?: number;
    devops_project?: string;
    status: string; // 'active' | 'done'
    created_by: string;
    created_at: string;
    // Joined / computed fields
    used_hours?: number;
    work_package_name?: string;
    project_name?: string;
}

export async function getFeatures(projectId?: string): Promise<WorkspaceFeature[]> {
    const pool = await getPool();
    const request = pool.request();
    let whereClause = '';
    if (projectId) {
        request.input('projectId', sql.UniqueIdentifier, projectId);
        whereClause = 'WHERE f.project_id = @projectId';
    }
    const result = await request.query(`
        SELECT 
            f.*,
            wp.name AS work_package_name,
            p.name AS project_name,
            COALESCE((
                SELECT SUM(te.duration_minutes) / 60.0
                FROM WorkspaceTimeEntries te
                WHERE te.feature_id = f.id AND te.duration_minutes IS NOT NULL
            ), 0) AS used_hours
        FROM WorkspaceFeatures f
        LEFT JOIN WorkspaceWorkPackages wp ON f.work_package_id = wp.id
        LEFT JOIN Projects p ON f.project_id = p.id
        ${whereClause}
        ORDER BY f.created_at DESC
    `);
    return result.recordset;
}

export async function getFeaturesByWorkPackage(workPackageId: number): Promise<WorkspaceFeature[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('workPackageId', sql.Int, workPackageId)
        .query(`
            SELECT 
                f.*,
                wp.name AS work_package_name,
                p.name AS project_name,
                COALESCE((
                    SELECT SUM(te.duration_minutes) / 60.0
                    FROM WorkspaceTimeEntries te
                    WHERE te.feature_id = f.id AND te.duration_minutes IS NOT NULL
                ), 0) AS used_hours
            FROM WorkspaceFeatures f
            LEFT JOIN WorkspaceWorkPackages wp ON f.work_package_id = wp.id
            LEFT JOIN Projects p ON f.project_id = p.id
            WHERE f.work_package_id = @workPackageId
            ORDER BY f.name ASC
        `);
    return result.recordset;
}

export async function addFeature(createdBy: string, projectId: string, workPackageId: number, name: string, description?: string, budgetHours: number = 0, deadline?: string, devopsWorkItemId?: number, devopsProject?: string) {
    const pool = await getPool();
    const result = await pool.request()
        .input('createdBy', sql.NVarChar, createdBy)
        .input('projectId', sql.UniqueIdentifier, projectId)
        .input('workPackageId', sql.Int, workPackageId)
        .input('name', sql.NVarChar, name)
        .input('description', sql.NVarChar, description || null)
        .input('budgetHours', sql.Decimal(10, 2), budgetHours)
        .input('deadline', sql.Date, deadline || null)
        .input('devopsWorkItemId', sql.Int, devopsWorkItemId || null)
        .input('devopsProject', sql.NVarChar, devopsProject || null)
        .query(`
            INSERT INTO WorkspaceFeatures (project_id, work_package_id, name, description, budget_hours, created_by, deadline, devops_work_item_id, devops_project)
            OUTPUT INSERTED.*
            VALUES (@projectId, @workPackageId, @name, @description, @budgetHours, @createdBy, @deadline, @devopsWorkItemId, @devopsProject)
        `);
    return result.recordset[0];
}

export async function updateFeature(id: number, name: string, description?: string, budgetHours: number = 0, deadline?: string, devopsWorkItemId?: number, devopsProject?: string, status?: string) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('name', sql.NVarChar, name)
        .input('description', sql.NVarChar, description || null)
        .input('budgetHours', sql.Decimal(10, 2), budgetHours)
        .input('deadline', sql.Date, deadline || null)
        .input('devopsWorkItemId', sql.Int, devopsWorkItemId || null)
        .input('devopsProject', sql.NVarChar, devopsProject || null)
        .input('status', sql.NVarChar, status || 'active')
        .query('UPDATE WorkspaceFeatures SET name = @name, description = @description, budget_hours = @budgetHours, deadline = @deadline, devops_work_item_id = @devopsWorkItemId, devops_project = @devopsProject, status = @status WHERE id = @id');
}

export async function deleteFeature(id: number) {
    const pool = await getPool();
    // Nullify feature_id on time entries first
    await pool.request()
        .input('id', sql.Int, id)
        .query('UPDATE WorkspaceTimeEntries SET feature_id = NULL WHERE feature_id = @id');
    await pool.request()
        .input('id', sql.Int, id)
        .query('DELETE FROM WorkspaceFeatures WHERE id = @id');
}

export async function getFeatureBudgetUsage(featureId: number): Promise<{ used_hours: number; budget_hours: number; over_budget: boolean }> {
    const pool = await getPool();
    const result = await pool.request()
        .input('featureId', sql.Int, featureId)
        .query(`
            SELECT 
                f.budget_hours,
                COALESCE((
                    SELECT SUM(te.duration_minutes) / 60.0
                    FROM WorkspaceTimeEntries te
                    WHERE te.feature_id = f.id AND te.duration_minutes IS NOT NULL
                ), 0) AS used_hours
            FROM WorkspaceFeatures f
            WHERE f.id = @featureId
        `);
    const row = result.recordset[0];
    if (!row) return { used_hours: 0, budget_hours: 0, over_budget: false };
    return {
        used_hours: parseFloat(row.used_hours) || 0,
        budget_hours: parseFloat(row.budget_hours) || 0,
        over_budget: row.budget_hours > 0 && parseFloat(row.used_hours) > parseFloat(row.budget_hours),
    };
}

// ============================================================
// Users & Tile Permissions
// ============================================================

export interface WorkspaceUser {
    id: number;
    email: string;
    display_name: string;
    role: string; // admin | manager | employee
    is_active: boolean;
    last_login?: string;
    created_at: string;
}

// Default admin emails (used as fallback when ADMIN_EMAILS env var is not set)
const DEFAULT_ADMIN_EMAILS = [
    'thosemann@rsmmicrosoft.com',
    'jmerfeld@rsmmicrosoft.com',
    'admin@rsmmicrosoft.com',
];

export async function upsertUser(email: string, displayName: string): Promise<WorkspaceUser> {
    const pool = await getPool();
    // Try to find existing user
    const existing = await pool.request()
        .input('email', sql.NVarChar, email)
        .query('SELECT * FROM WorkspaceUsers WHERE email = @email');

    // Check if this email should be auto-promoted to admin
    const envAdminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
    const adminEmails = envAdminEmails.length > 0 ? envAdminEmails : DEFAULT_ADMIN_EMAILS.map(e => e.toLowerCase());
    const isAdminEmail = adminEmails.includes(email.toLowerCase());

    if (existing.recordset.length > 0) {
        const currentRole = existing.recordset[0].role;
        const newRole = isAdminEmail && currentRole !== 'admin' ? 'admin' : currentRole;
        await pool.request()
            .input('email', sql.NVarChar, email)
            .input('displayName', sql.NVarChar, displayName)
            .input('role', sql.NVarChar, newRole)
            .query('UPDATE WorkspaceUsers SET last_login = GETUTCDATE(), display_name = @displayName, role = @role WHERE email = @email');
        return { ...existing.recordset[0], display_name: displayName, role: newRole };
    }

    // Create new user — no tile permissions granted by default (opt-in policy).
    // Admins bypass permission checks entirely via `requireTileAccess`, so admin-email users
    // see everything even without rows in WorkspaceTilePermissions.
    const insertResult = await pool.request()
        .input('email', sql.NVarChar, email)
        .input('displayName', sql.NVarChar, displayName)
        .input('role', sql.NVarChar, isAdminEmail ? 'admin' : 'employee')
        .query(`
            INSERT INTO WorkspaceUsers (email, display_name, role, is_active, last_login)
            OUTPUT INSERTED.*
            VALUES (@email, @displayName, @role, 1, GETUTCDATE())
        `);

    return insertResult.recordset[0];
}

export async function getUserByEmail(email: string): Promise<WorkspaceUser | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('email', sql.NVarChar, email)
        .query('SELECT * FROM WorkspaceUsers WHERE email = @email');
    return result.recordset[0] || null;
}

export async function getUserById(userId: number): Promise<WorkspaceUser | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.Int, userId)
        .query('SELECT * FROM WorkspaceUsers WHERE id = @id');
    return result.recordset[0] || null;
}

export async function listUsers(): Promise<WorkspaceUser[]> {
    const pool = await getPool();
    const result = await pool.request()
        .query('SELECT * FROM WorkspaceUsers ORDER BY display_name');
    return result.recordset;
}

export async function hasAnyAdmin(): Promise<boolean> {
    const pool = await getPool();
    const result = await pool.request()
        .query("SELECT TOP 1 id FROM WorkspaceUsers WHERE role = 'admin'");
    return result.recordset.length > 0;
}

export async function countActiveAdmins(): Promise<number> {
    const pool = await getPool();
    const result = await pool.request()
        .query("SELECT COUNT(*) as cnt FROM WorkspaceUsers WHERE role = 'admin' AND is_active = 1");
    return result.recordset[0].cnt;
}

export async function updateUserActive(userId: number, isActive: boolean): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, userId)
        .input('isActive', sql.Bit, isActive ? 1 : 0)
        .query('UPDATE WorkspaceUsers SET is_active = @isActive WHERE id = @id');
}

export async function updateUserRole(userId: number, role: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, userId)
        .input('role', sql.NVarChar, role)
        .query('UPDATE WorkspaceUsers SET role = @role WHERE id = @id');
}

export interface TilePermission {
    isVisible: boolean;
    isEnabled: boolean;
}

export async function getTilePermissions(userId: number): Promise<Record<string, TilePermission>> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.Int, userId)
        .query('SELECT tile_key, is_visible, is_enabled FROM WorkspaceTilePermissions WHERE user_id = @userId');

    const perms: Record<string, TilePermission> = {};
    for (const row of result.recordset) {
        perms[row.tile_key] = { isVisible: !!row.is_visible, isEnabled: !!row.is_enabled };
    }
    return perms;
}

/**
 * Legacy helper — still used by requireTileAccess. Returns only the access (is_enabled) bit.
 * Missing entries are absent from the map (= no access for non-admins).
 */
export async function getTileAccessMap(userId: number): Promise<Record<string, boolean>> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.Int, userId)
        .query('SELECT tile_key, is_enabled FROM WorkspaceTilePermissions WHERE user_id = @userId');

    const perms: Record<string, boolean> = {};
    for (const row of result.recordset) {
        perms[row.tile_key] = !!row.is_enabled;
    }
    return perms;
}

/**
 * Upserts only the `is_enabled` bit for the given tile keys without touching `is_visible`.
 * Used for non-dashboard tile-permissions like customer-access keys (`customer:<slug>`),
 * where visibility is irrelevant and only access matters.
 */
export async function setTileAccessOnly(userId: number, accessMap: Record<string, boolean>): Promise<void> {
    const pool = await getPool();
    for (const [tileKey, enabled] of Object.entries(accessMap)) {
        await pool.request()
            .input('userId', sql.Int, userId)
            .input('tileKey', sql.NVarChar, tileKey)
            .input('enabled', sql.Bit, enabled ? 1 : 0)
            .query(`
                MERGE WorkspaceTilePermissions AS target
                USING (SELECT @userId AS user_id, @tileKey AS tile_key) AS source
                ON target.user_id = source.user_id AND target.tile_key = source.tile_key
                WHEN MATCHED THEN UPDATE SET is_enabled = @enabled
                WHEN NOT MATCHED THEN INSERT (user_id, tile_key, is_visible, is_enabled) VALUES (@userId, @tileKey, 0, @enabled);
            `);
    }
}

export async function setTilePermissions(userId: number, tiles: Record<string, TilePermission>): Promise<void> {
    const pool = await getPool();
    for (const [tileKey, perm] of Object.entries(tiles)) {
        await pool.request()
            .input('userId', sql.Int, userId)
            .input('tileKey', sql.NVarChar, tileKey)
            .input('isVisible', sql.Bit, perm.isVisible ? 1 : 0)
            .input('isEnabled', sql.Bit, perm.isEnabled ? 1 : 0)
            .query(`
                MERGE WorkspaceTilePermissions AS target
                USING (SELECT @userId AS user_id, @tileKey AS tile_key) AS source
                ON target.user_id = source.user_id AND target.tile_key = source.tile_key
                WHEN MATCHED THEN UPDATE SET is_visible = @isVisible, is_enabled = @isEnabled
                WHEN NOT MATCHED THEN INSERT (user_id, tile_key, is_visible, is_enabled) VALUES (@userId, @tileKey, @isVisible, @isEnabled);
            `);
    }
}

// ============================================================
// TEAM MEMBERS (Capacity Planning)
// ============================================================

export interface WorkspaceTeamMember {
    id: number;
    user_email: string;
    display_name: string;
    weekly_capacity_hours: number;
    is_active: boolean;
    team_role: string;
    hourly_rate: number;
    created_at: string;
}

export async function getTeamMembers(): Promise<WorkspaceTeamMember[]> {
    const pool = await getPool();
    const result = await pool.request()
        .query('SELECT * FROM WorkspaceTeamMembers WHERE is_active = 1 ORDER BY display_name');
    return result.recordset;
}

export async function upsertTeamMember(email: string, displayName: string, weeklyHours: number = 40, teamRole: string = 'consultant', hourlyRate: number = 0): Promise<WorkspaceTeamMember> {
    const pool = await getPool();
    const existing = await pool.request()
        .input('email', sql.NVarChar, email)
        .query('SELECT * FROM WorkspaceTeamMembers WHERE user_email = @email');

    if (existing.recordset.length > 0) {
        await pool.request()
            .input('email', sql.NVarChar, email)
            .input('displayName', sql.NVarChar, displayName)
            .input('weeklyHours', sql.Decimal(5, 2), weeklyHours)
            .input('teamRole', sql.NVarChar, teamRole)
            .input('hourlyRate', sql.Decimal(8, 2), hourlyRate)
            .query('UPDATE WorkspaceTeamMembers SET display_name = @displayName, weekly_capacity_hours = @weeklyHours, team_role = @teamRole, hourly_rate = @hourlyRate WHERE user_email = @email');
        return { ...existing.recordset[0], display_name: displayName, weekly_capacity_hours: weeklyHours, team_role: teamRole, hourly_rate: hourlyRate };
    }

    const result = await pool.request()
        .input('email', sql.NVarChar, email)
        .input('displayName', sql.NVarChar, displayName)
        .input('weeklyHours', sql.Decimal(5, 2), weeklyHours)
        .input('teamRole', sql.NVarChar, teamRole)
        .input('hourlyRate', sql.Decimal(8, 2), hourlyRate)
        .query(`
            INSERT INTO WorkspaceTeamMembers (user_email, display_name, weekly_capacity_hours, team_role, hourly_rate)
            OUTPUT INSERTED.*
            VALUES (@email, @displayName, @weeklyHours, @teamRole, @hourlyRate)
        `);
    return result.recordset[0];
}

export async function deleteTeamMember(id: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .query('UPDATE WorkspaceTeamMembers SET is_active = 0 WHERE id = @id');
}

// ============================================================
// CAPACITY PLANS
// ============================================================

export interface WorkspaceCapacityPlan {
    id: number;
    team_member_id: number;
    project_id: string;
    month: string;
    planned_hours: number;
    // Joined
    member_name?: string;
    member_email?: string;
    project_name?: string;
}

export async function getCapacityPlans(fromMonth: string, toMonth: string): Promise<WorkspaceCapacityPlan[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('from', sql.Date, fromMonth)
        .input('to', sql.Date, toMonth)
        .query(`
            SELECT cp.*, tm.display_name AS member_name, tm.user_email AS member_email, p.name AS project_name
            FROM WorkspaceCapacityPlans cp
            JOIN WorkspaceTeamMembers tm ON cp.team_member_id = tm.id
            JOIN Projects p ON cp.project_id = p.id
            WHERE cp.month >= @from AND cp.month <= @to
            ORDER BY cp.month, tm.display_name
        `);
    return result.recordset;
}

export async function upsertCapacityPlan(teamMemberId: number, projectId: string, month: string, plannedHours: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('teamMemberId', sql.Int, teamMemberId)
        .input('projectId', sql.UniqueIdentifier, projectId)
        .input('month', sql.Date, month)
        .input('hours', sql.Decimal(10, 2), plannedHours)
        .query(`
            MERGE WorkspaceCapacityPlans AS target
            USING (SELECT @teamMemberId AS team_member_id, @projectId AS project_id, @month AS month) AS source
            ON target.team_member_id = source.team_member_id AND target.project_id = source.project_id AND target.month = source.month
            WHEN MATCHED THEN UPDATE SET planned_hours = @hours
            WHEN NOT MATCHED THEN INSERT (team_member_id, project_id, month, planned_hours) VALUES (@teamMemberId, @projectId, @month, @hours);
        `);
}

export async function deleteCapacityPlan(id: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .query('DELETE FROM WorkspaceCapacityPlans WHERE id = @id');
}

// ============================================================
// TEAM WORKLOAD (Cross-user time entries)
// ============================================================

export interface TeamWorkloadEntry {
    user_id: string;
    display_name: string;
    weekly_capacity_hours: number;
    total_hours: number;
    billable_hours: number;
    entry_count: number;
}

export async function getTeamWorkload(fromDate: Date, toDate: Date): Promise<TeamWorkloadEntry[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('from', sql.DateTime2, fromDate)
        .input('to', sql.DateTime2, toDate)
        .query(`
            SELECT 
                te.user_id,
                COALESCE(tm.display_name, wu.display_name, te.user_id) AS display_name,
                COALESCE(tm.weekly_capacity_hours, 40) AS weekly_capacity_hours,
                COALESCE(SUM(te.duration_minutes), 0) / 60.0 AS total_hours,
                COALESCE(SUM(CASE WHEN wp.is_billable = 1 AND p.is_internal = 0 AND te.hauptleistung = 1 THEN te.duration_minutes ELSE 0 END), 0) / 60.0 AS billable_hours,
                COUNT(te.id) AS entry_count
            FROM WorkspaceTimeEntries te
            LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            LEFT JOIN Projects p ON wp.project_id = p.id
            LEFT JOIN WorkspaceTeamMembers tm ON te.user_id = tm.user_email
            LEFT JOIN WorkspaceUsers wu ON te.user_id = wu.email
            WHERE te.start_time >= @from AND te.start_time <= @to AND te.duration_minutes IS NOT NULL
            GROUP BY te.user_id, tm.display_name, wu.display_name, tm.weekly_capacity_hours
            ORDER BY display_name
        `);
    return result.recordset;
}

// Get all time entries across all users (for managers/admins)
export async function getAllTimeEntriesForPeriod(fromDate: Date, toDate: Date): Promise<WorkspaceTimeEntry[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('from', sql.DateTime2, fromDate)
        .input('to', sql.DateTime2, toDate)
        .query(`
            SELECT 
                te.*, 
                wp.name AS work_package_name,
                wp.is_billable AS wp_is_billable,
                p.name AS project_name,
                p.is_internal AS p_is_internal,
                f.name AS feature_name,
                f.budget_hours AS feature_budget_hours,
                COALESCE((
                    SELECT SUM(te2.duration_minutes) / 60.0
                    FROM WorkspaceTimeEntries te2
                    WHERE te2.feature_id = te.feature_id AND te2.duration_minutes IS NOT NULL
                ), 0) AS feature_used_hours,
                COALESCE(tm.display_name, wu.display_name, te.user_id) AS user_display_name
            FROM WorkspaceTimeEntries te
            LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            LEFT JOIN Projects p ON wp.project_id = p.id
            LEFT JOIN WorkspaceFeatures f ON te.feature_id = f.id
            LEFT JOIN WorkspaceTeamMembers tm ON te.user_id = tm.user_email
            LEFT JOIN WorkspaceUsers wu ON te.user_id = wu.email
            WHERE te.start_time >= @from AND te.start_time <= @to
            ORDER BY te.start_time DESC
        `);
    return result.recordset;
}

// ============================================================
// DASHBOARD AGGREGATION
// ============================================================

export interface ProjectDashboardData {
    project_id: string;
    project_name: string;
    budget_hours: number;
    budget_amount: number;
    is_internal: boolean;
    total_used_hours: number;
    total_entries: number;
    billable_hours: number;
    phases: {
        phase: string;
        budget_hours: number;
        used_hours: number;
        wp_count: number;
    }[];
    team_split: {
        user_id: string;
        display_name: string;
        hours: number;
    }[];
}

export async function getProjectDashboard(projectId: string): Promise<ProjectDashboardData | null> {
    const pool = await getPool();

    // Project info
    const projResult = await pool.request()
        .input('projectId', sql.UniqueIdentifier, projectId)
        .query('SELECT * FROM Projects WHERE id = @projectId');
    if (!projResult.recordset[0]) return null;
    const project = projResult.recordset[0];

    // Budget usage
    const usage = await getProjectBudgetUsage(projectId);

    // Billable hours
    const billableResult = await pool.request()
        .input('projectId', sql.UniqueIdentifier, projectId)
        .query(`
            SELECT COALESCE(SUM(te.duration_minutes), 0) / 60.0 AS billable_hours
            FROM WorkspaceTimeEntries te
            JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            WHERE wp.project_id = @projectId AND wp.is_billable = 1 AND te.hauptleistung = 1 AND te.duration_minutes IS NOT NULL
        `);

    // Phase breakdown
    const phaseResult = await pool.request()
        .input('projectId', sql.UniqueIdentifier, projectId)
        .query(`
            SELECT
                COALESCE(wp.phase, 'ungrouped') AS phase,
                COALESCE(SUM(wp.budget_hours), 0) AS budget_hours,
                COALESCE(SUM(te_sum.used_hours), 0) AS used_hours,
                COUNT(DISTINCT wp.id) AS wp_count
            FROM WorkspaceWorkPackages wp
            LEFT JOIN (
                SELECT work_package_id, SUM(duration_minutes) / 60.0 AS used_hours
                FROM WorkspaceTimeEntries
                WHERE duration_minutes IS NOT NULL
                GROUP BY work_package_id
            ) te_sum ON wp.id = te_sum.work_package_id
            WHERE wp.project_id = @projectId
            GROUP BY wp.phase
            ORDER BY MIN(wp.sort_order)
        `);

    // Team split
    const teamResult = await pool.request()
        .input('projectId', sql.UniqueIdentifier, projectId)
        .query(`
            SELECT
                te.user_id,
                COALESCE(tm.display_name, wu.display_name, te.user_id) AS display_name,
                SUM(te.duration_minutes) / 60.0 AS hours
            FROM WorkspaceTimeEntries te
            JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            LEFT JOIN WorkspaceTeamMembers tm ON te.user_id = tm.user_email
            LEFT JOIN WorkspaceUsers wu ON te.user_id = wu.email
            WHERE wp.project_id = @projectId AND te.duration_minutes IS NOT NULL
            GROUP BY te.user_id, tm.display_name, wu.display_name
            ORDER BY hours DESC
        `);

    return {
        project_id: String(project.id),
        project_name: project.name,
        budget_hours: project.budget_hours != null ? Number(project.budget_hours) : 0,
        budget_amount: project.budget_amount != null ? Number(project.budget_amount) : 0,
        is_internal: !!project.is_internal,
        total_used_hours: usage.total_hours,
        total_entries: usage.total_entries,
        billable_hours: billableResult.recordset[0]?.billable_hours || 0,
        phases: phaseResult.recordset,
        team_split: teamResult.recordset,
    };
}

// ============================================================
// PROJECT TEMPLATES (BC Quick Create)
// ============================================================

export interface ProjectTemplate {
    id: number;
    name: string;
    description?: string;
    template_data: string; // JSON
    created_at: string;
}

export async function getProjectTemplates(): Promise<ProjectTemplate[]> {
    const pool = await getPool();
    const result = await pool.request()
        .query('SELECT * FROM WorkspaceProjectTemplates ORDER BY name');
    return result.recordset;
}

export async function createProjectFromTemplate(
    createdBy: string,
    projectName: string,
    description: string,
    templateId: number,
    budgetHours: number,
    budgetAmount: number
): Promise<{ project: any; workPackages: any[] }> {
    const pool = await getPool();

    // Get template
    const tmplResult = await pool.request()
        .input('id', sql.Int, templateId)
        .query('SELECT * FROM WorkspaceProjectTemplates WHERE id = @id');
    if (!tmplResult.recordset[0]) throw new Error('Template not found');

    const template = JSON.parse(tmplResult.recordset[0].template_data);

    // Create project
    const project = await addProject(createdBy, projectName, description, false, budgetHours, budgetAmount);

    // Create work packages from template phases
    const workPackages: any[] = [];
    for (const phase of template.phases) {
        const phaseBudgetHours = Math.round((budgetHours * phase.budgetPercent) / 100 * 100) / 100;
        const phaseBudgetAmount = Math.round((budgetAmount * phase.budgetPercent) / 100 * 100) / 100;

        for (const wp of phase.workPackages) {
            const wpBudget = Math.round((phaseBudgetHours / phase.workPackages.length) * 100) / 100;
            const result = await pool.request()
                .input('projectId', sql.UniqueIdentifier, project.id)
                .input('name', sql.NVarChar, wp.name)
                .input('code', sql.NVarChar, wp.code || null)
                .input('isBillable', sql.Bit, wp.isBillable !== false)
                .input('budgetHours', sql.Decimal(10, 2), wpBudget)
                .input('budgetAmount', sql.Decimal(12, 2), 0)
                .input('phase', sql.NVarChar, phase.phase)
                .input('sortOrder', sql.Int, phase.sortOrder)
                .query(`
                    INSERT INTO WorkspaceWorkPackages (project_id, name, code, is_billable, budget_hours, budget_amount, phase, sort_order)
                    OUTPUT INSERTED.*
                    VALUES (@projectId, @name, @code, @isBillable, @budgetHours, @budgetAmount, @phase, @sortOrder)
                `);
            workPackages.push(result.recordset[0]);
        }
    }

    return { project, workPackages };
}

// ============================================================
// WP BUDGET HELPERS (updated)
// ============================================================

export async function getWorkPackageBudgetUsage(workPackageId: number): Promise<{ used_hours: number; budget_hours: number }> {
    const pool = await getPool();
    const result = await pool.request()
        .input('wpId', sql.Int, workPackageId)
        .query(`
            SELECT 
                wp.budget_hours,
                COALESCE(SUM(te.duration_minutes), 0) / 60.0 AS used_hours
            FROM WorkspaceWorkPackages wp
            LEFT JOIN WorkspaceTimeEntries te ON te.work_package_id = wp.id AND te.duration_minutes IS NOT NULL
            WHERE wp.id = @wpId
            GROUP BY wp.budget_hours
        `);
    const row = result.recordset[0];
    return { used_hours: parseFloat(row?.used_hours) || 0, budget_hours: parseFloat(row?.budget_hours) || 0 };
}
