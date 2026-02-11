import sql from 'mssql';
import { getPool } from './sql-client';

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
    project_id?: number;
    created_at: string;
}

export async function getTodos(userId: string, includeShared: boolean = true): Promise<WorkspaceTodo[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query(`
            SELECT * FROM WorkspaceTodos 
            WHERE user_id = @userId ${includeShared ? "OR visibility = 'shared'" : ''}
            ORDER BY created_at DESC
        `);
    return result.recordset;
}

export async function addTodo(userId: string, title: string, dueDate?: string, visibility: string = 'personal', projectId?: number) {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .input('title', sql.NVarChar, title)
        .input('dueDate', sql.Date, dueDate || null)
        .input('visibility', sql.NVarChar, visibility)
        .input('projectId', sql.Int, projectId || null)
        .query(`
            INSERT INTO WorkspaceTodos (user_id, title, due_date, visibility, project_id)
            OUTPUT INSERTED.*
            VALUES (@userId, @title, @dueDate, @visibility, @projectId)
        `);
    return result.recordset[0];
}

export async function toggleTodo(id: number, completed: boolean) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('completed', sql.Bit, completed)
        .query('UPDATE WorkspaceTodos SET completed = @completed WHERE id = @id');
}

export async function updateTodo(id: number, title: string, dueDate?: string, visibility?: string) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('title', sql.NVarChar, title)
        .input('dueDate', sql.Date, dueDate || null)
        .input('visibility', sql.NVarChar, visibility || 'personal')
        .query('UPDATE WorkspaceTodos SET title = @title, due_date = @dueDate, visibility = @visibility WHERE id = @id');
}

export async function deleteTodo(id: number, userId: string) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('userId', sql.NVarChar, userId)
        .query("DELETE FROM WorkspaceTodos WHERE id = @id AND (user_id = @userId OR visibility = 'shared')");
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

export async function getNotes(userId: string, includeShared: boolean = true): Promise<WorkspaceNote[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query(`
            SELECT * FROM WorkspaceNotes 
            WHERE user_id = @userId ${includeShared ? "OR visibility = 'shared'" : ''}
            ORDER BY updated_at DESC
        `);
    return result.recordset;
}

export async function saveNote(userId: string, id: number | null, title: string, content: string, visibility: string = 'personal') {
    const pool = await getPool();
    if (id) {
        await pool.request()
            .input('id', sql.Int, id)
            .input('title', sql.NVarChar, title)
            .input('content', sql.NVarChar, content)
            .input('visibility', sql.NVarChar, visibility)
            .query('UPDATE WorkspaceNotes SET title = @title, content = @content, visibility = @visibility, updated_at = GETUTCDATE() WHERE id = @id');
        return { id };
    } else {
        const result = await pool.request()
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
    }
}

export async function deleteNote(id: number, userId: string) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('userId', sql.NVarChar, userId)
        .query("DELETE FROM WorkspaceNotes WHERE id = @id AND (user_id = @userId OR visibility = 'shared')");
}

// =============================================
// PROJECTS (shared)
// =============================================

export interface WorkspaceProject {
    id: number;
    name: string;
    description?: string;
    is_internal: boolean;
    budget_hours: number;
    budget_amount: number;
    created_by: string;
    created_at: string;
}

export async function getProjects(): Promise<WorkspaceProject[]> {
    const pool = await getPool();
    const result = await pool.request()
        .query('SELECT * FROM WorkspaceProjects ORDER BY name ASC');
    return result.recordset;
}

export async function addProject(createdBy: string, name: string, description?: string, isInternal: boolean = false, budgetHours: number = 0, budgetAmount: number = 0) {
    const pool = await getPool();
    const result = await pool.request()
        .input('createdBy', sql.NVarChar, createdBy)
        .input('name', sql.NVarChar, name)
        .input('description', sql.NVarChar, description || null)
        .input('isInternal', sql.Bit, isInternal)
        .input('budgetHours', sql.Decimal(10, 2), budgetHours)
        .input('budgetAmount', sql.Decimal(12, 2), budgetAmount)
        .query(`
            INSERT INTO WorkspaceProjects (name, description, is_internal, budget_hours, budget_amount, created_by)
            OUTPUT INSERTED.*
            VALUES (@name, @description, @isInternal, @budgetHours, @budgetAmount, @createdBy)
        `);
    return result.recordset[0];
}

export async function updateProject(id: number, name: string, description?: string, isInternal: boolean = false, budgetHours: number = 0, budgetAmount: number = 0) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('name', sql.NVarChar, name)
        .input('description', sql.NVarChar, description || null)
        .input('isInternal', sql.Bit, isInternal)
        .input('budgetHours', sql.Decimal(10, 2), budgetHours)
        .input('budgetAmount', sql.Decimal(12, 2), budgetAmount)
        .query('UPDATE WorkspaceProjects SET name = @name, description = @description, is_internal = @isInternal, budget_hours = @budgetHours, budget_amount = @budgetAmount WHERE id = @id');
}

export async function deleteProject(id: number) {
    const pool = await getPool();
    // CASCADE delete handles work packages and time entries via FK
    await pool.request()
        .input('id', sql.Int, id)
        .query('DELETE FROM WorkspaceProjects WHERE id = @id');
}

// =============================================
// WORK PACKAGES
// =============================================

export interface WorkspaceWorkPackage {
    id: number;
    project_id: number;
    name: string;
    code?: string;
    is_billable: boolean;
}

export async function getWorkPackages(projectId: number): Promise<WorkspaceWorkPackage[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('projectId', sql.Int, projectId)
        .query('SELECT * FROM WorkspaceWorkPackages WHERE project_id = @projectId ORDER BY name ASC');
    return result.recordset;
}

export async function addWorkPackage(projectId: number, name: string, code?: string, isBillable: boolean = true) {
    const pool = await getPool();
    const result = await pool.request()
        .input('projectId', sql.Int, projectId)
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
}

export async function getTimeEntries(userId: string): Promise<WorkspaceTimeEntry[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query(`
            SELECT 
                te.*, 
                wp.name AS work_package_name,
                wp.is_billable AS wp_is_billable,
                p.name AS project_name,
                p.is_internal AS p_is_internal
            FROM WorkspaceTimeEntries te
            LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            LEFT JOIN WorkspaceProjects p ON wp.project_id = p.id
            WHERE te.user_id = @userId
            ORDER BY te.start_time DESC
        `);
    return result.recordset;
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

    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .input('start', sql.DateTime2, monday)
        .input('end', sql.DateTime2, sunday)
        .query(`
            SELECT 
                te.*, 
                wp.name AS work_package_name,
                wp.is_billable AS wp_is_billable,
                p.name AS project_name,
                p.is_internal AS p_is_internal
            FROM WorkspaceTimeEntries te
            LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            LEFT JOIN WorkspaceProjects p ON wp.project_id = p.id
            WHERE te.user_id = @userId AND te.start_time >= @start AND te.start_time <= @end
            ORDER BY te.start_time DESC
        `);
    return result.recordset;
}

export async function getTimeEntriesForMonth(userId: string, monthOffset: number = 0): Promise<WorkspaceTimeEntry[]> {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + monthOffset + 1, 0, 23, 59, 59, 999);

    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .input('start', sql.DateTime2, firstDay)
        .input('end', sql.DateTime2, lastDay)
        .query(`
            SELECT 
                te.*, 
                wp.name AS work_package_name,
                wp.is_billable AS wp_is_billable,
                p.name AS project_name,
                p.is_internal AS p_is_internal
            FROM WorkspaceTimeEntries te
            LEFT JOIN WorkspaceWorkPackages wp ON te.work_package_id = wp.id
            LEFT JOIN WorkspaceProjects p ON wp.project_id = p.id
            WHERE te.user_id = @userId AND te.start_time >= @start AND te.start_time <= @end
            ORDER BY te.start_time DESC
        `);
    return result.recordset;
}

export async function startTimeEntry(userId: string, description: string, workPackageId?: number, ons?: string, internalNote?: string, hauptleistung: boolean = false) {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .input('description', sql.NVarChar, description)
        .input('workPackageId', sql.Int, workPackageId || null)
        .input('startTime', sql.DateTime2, new Date())
        .input('ons', sql.NVarChar, ons || null)
        .input('internalNote', sql.NVarChar, internalNote || null)
        .input('hauptleistung', sql.Bit, hauptleistung)
        .query(`
            INSERT INTO WorkspaceTimeEntries (user_id, description, work_package_id, start_time, ons, internal_note, hauptleistung)
            OUTPUT INSERTED.*
            VALUES (@userId, @description, @workPackageId, @startTime, @ons, @internalNote, @hauptleistung)
        `);
    return result.recordset[0];
}

export async function stopTimeEntry(id: number, userId: string, description?: string, ons?: string, internalNote?: string, hauptleistung: boolean = false) {
    const pool = await getPool();
    
    // Get start time
    const entry = await pool.request()
        .input('id', sql.Int, id)
        .input('userId', sql.NVarChar, userId)
        .query('SELECT start_time FROM WorkspaceTimeEntries WHERE id = @id AND user_id = @userId');
    
    if (!entry.recordset[0]) return null;
    
    const start = new Date(entry.recordset[0].start_time);
    const end = new Date();
    const diffMinutes = (end.getTime() - start.getTime()) / 60000;
    const roundedDuration = Math.max(15, Math.ceil(diffMinutes / 15) * 15);

    await pool.request()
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
}

export async function addManualTimeEntry(userId: string, description: string, workPackageId: number, startTime: string, durationMinutes: number, ons?: string, internalNote?: string, hauptleistung: boolean = false) {
    const start = new Date(startTime);
    const end = new Date(start.getTime() + durationMinutes * 60000);
    
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .input('description', sql.NVarChar, description)
        .input('workPackageId', sql.Int, workPackageId)
        .input('startTime', sql.DateTime2, start)
        .input('endTime', sql.DateTime2, end)
        .input('duration', sql.Int, durationMinutes)
        .input('ons', sql.NVarChar, ons || null)
        .input('internalNote', sql.NVarChar, internalNote || null)
        .input('hauptleistung', sql.Bit, hauptleistung)
        .query(`
            INSERT INTO WorkspaceTimeEntries (user_id, description, work_package_id, start_time, end_time, duration_minutes, ons, internal_note, hauptleistung)
            OUTPUT INSERTED.*
            VALUES (@userId, @description, @workPackageId, @startTime, @endTime, @duration, @ons, @internalNote, @hauptleistung)
        `);
    return result.recordset[0];
}

export async function updateTimeEntry(id: number, userId: string, description: string, ons: string, internalNote: string, hauptleistung: boolean) {
    const pool = await getPool();
    await pool.request()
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
}

export async function deleteTimeEntry(id: number, userId: string) {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.Int, id)
        .input('userId', sql.NVarChar, userId)
        .query('DELETE FROM WorkspaceTimeEntries WHERE id = @id AND user_id = @userId');
}

// =============================================
// BUDGET HELPERS
// =============================================

export async function getProjectBudgetUsage(projectId: number): Promise<{ total_hours: number; total_entries: number }> {
    const pool = await getPool();
    const result = await pool.request()
        .input('projectId', sql.Int, projectId)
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
