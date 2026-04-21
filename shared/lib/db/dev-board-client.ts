import sql from 'mssql';
import { getPool } from './sql-client';

// =============================================
// TYPES
// =============================================

export type BoardLane = 'design' | 'analysis' | 'approval' | 'coding' | 'code_review' | 'optimizing' | 'consultant_test' | 'failed_consultant' | 'customer_test' | 'failed_customer' | 'go_live' | 'done';

export interface DevBoardCard {
    id: string;
    user_id: string;
    devops_project: string;
    work_item_id: number;
    work_item_type: string | null;
    title: string | null;
    description: string | null;
    priority: number;
    assigned_to: string | null;
    area_path: string | null;
    iteration_path: string | null;
    lane: BoardLane;
    lane_order: number;
    ai_analysis: string | null;
    ai_analyzed_at: string | null;
    repo_url: string | null;
    local_repo_path: string | null;
    base_branch: string;
    target_branch: string | null;
    automation_status: string | null;
    automation_log: string | null;
    automation_started: string | null;
    automation_finished: string | null;
    pr_url: string | null;
    reviewer_email: string | null;
    auto_development: boolean;
    devops_state: string | null;
    customer_contact: string | null;
    consultant_contact: string | null;
    developer_contact: string | null;
    state_changed_at: string | null;
    last_reminder_at: string | null;
    iteration_count: number;
    last_synced_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface DevBoardConfig {
    id: string;
    user_id: string;
    watched_projects: string[];
    watched_work_item_types: string[];
    project_repo_map: Record<string, {
        repoUrl: string;
        localPath: string;
        baseBranch?: string;
        patSecret?: string;
        knowledgeIndex?: string; // Azure Search Index name for customer-specific knowledge
        environments?: {
            test?: { branch: string; workflow?: string; url?: string };
            uat?: { branch: string; workflow?: string; url?: string };
            prod?: { branch: string; workflow?: string; url?: string };
        };
    }>;
    cron_enabled: boolean;
    cron_interval_min: number;
    auto_analyze: boolean;
    auto_start: boolean;
    default_reviewer: string | null;
}

// =============================================
// CARDS
// =============================================

export async function getDevBoardCards(userId: string): Promise<DevBoardCard[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query(`
            SELECT * FROM DevBoardCards
            WHERE user_id = @userId
            ORDER BY lane_order ASC, updated_at DESC
        `);
    return result.recordset;
}

export async function getDevBoardCardById(id: string): Promise<DevBoardCard | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('SELECT * FROM DevBoardCards WHERE id = @id');
    return result.recordset[0] || null;
}

export async function upsertDevBoardCard(
    userId: string,
    devopsProject: string,
    workItemId: number,
    fields: Partial<Omit<DevBoardCard, 'id' | 'user_id' | 'devops_project' | 'work_item_id' | 'created_at'>>
): Promise<DevBoardCard> {
    const pool = await getPool();

    // Check if card exists
    const existing = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .input('project', sql.NVarChar, devopsProject)
        .input('wiId', sql.Int, workItemId)
        .query('SELECT id FROM DevBoardCards WHERE user_id = @userId AND devops_project = @project AND work_item_id = @wiId');

    if (existing.recordset.length > 0) {
        // Update existing
        const cardId = existing.recordset[0].id;
        const setClauses: string[] = ['updated_at = GETUTCDATE()'];
        const request = pool.request().input('cardId', sql.UniqueIdentifier, cardId);

        if (fields.title !== undefined) { request.input('title', sql.NVarChar, fields.title); setClauses.push('title = @title'); }
        if (fields.description !== undefined) { request.input('description', sql.NVarChar, fields.description); setClauses.push('description = @description'); }
        if (fields.work_item_type !== undefined) { request.input('wiType', sql.NVarChar, fields.work_item_type); setClauses.push('work_item_type = @wiType'); }
        if (fields.priority !== undefined) { request.input('priority', sql.Int, fields.priority); setClauses.push('priority = @priority'); }
        if (fields.assigned_to !== undefined) { request.input('assignedTo', sql.NVarChar, fields.assigned_to); setClauses.push('assigned_to = @assignedTo'); }
        if (fields.area_path !== undefined) { request.input('areaPath', sql.NVarChar, fields.area_path); setClauses.push('area_path = @areaPath'); }
        if (fields.iteration_path !== undefined) { request.input('iterationPath', sql.NVarChar, fields.iteration_path); setClauses.push('iteration_path = @iterationPath'); }
        if (fields.lane !== undefined) { request.input('lane', sql.NVarChar, fields.lane); setClauses.push('lane = @lane'); }
        if (fields.auto_development !== undefined) { request.input('autoDev', sql.Bit, fields.auto_development); setClauses.push('auto_development = @autoDev'); }
        if (fields.devops_state !== undefined) {
            request.input('devopsState', sql.NVarChar, fields.devops_state);
            setClauses.push('devops_state = @devopsState');
            setClauses.push(`state_changed_at = CASE WHEN devops_state <> @devopsState OR state_changed_at IS NULL THEN GETUTCDATE() ELSE state_changed_at END`);
        }
        if (fields.customer_contact !== undefined) { request.input('custContact', sql.NVarChar, fields.customer_contact); setClauses.push('customer_contact = @custContact'); }
        if (fields.consultant_contact !== undefined) { request.input('consContact', sql.NVarChar, fields.consultant_contact); setClauses.push('consultant_contact = @consContact'); }
        if (fields.developer_contact !== undefined) { request.input('devContact', sql.NVarChar, fields.developer_contact); setClauses.push('developer_contact = @devContact'); }
        if (fields.last_synced_at !== undefined) { setClauses.push('last_synced_at = GETUTCDATE()'); }

        const result = await request.query(`UPDATE DevBoardCards SET ${setClauses.join(', ')} OUTPUT INSERTED.* WHERE id = @cardId`);
        return result.recordset[0];
    } else {
        // Insert new
        const result = await pool.request()
            .input('userId', sql.NVarChar, userId)
            .input('project', sql.NVarChar, devopsProject)
            .input('wiId', sql.Int, workItemId)
            .input('title', sql.NVarChar, fields.title || null)
            .input('description', sql.NVarChar, fields.description || null)
            .input('wiType', sql.NVarChar, fields.work_item_type || null)
            .input('priority', sql.Int, fields.priority || 2)
            .input('assignedTo', sql.NVarChar, fields.assigned_to || null)
            .input('areaPath', sql.NVarChar, fields.area_path || null)
            .input('iterationPath', sql.NVarChar, fields.iteration_path || null)
            .input('lane', sql.NVarChar, fields.lane || 'design')
            .input('autoDev', sql.Bit, fields.auto_development || false)
            .input('devopsState', sql.NVarChar, fields.devops_state || null)
            .input('custContact', sql.NVarChar, fields.customer_contact || null)
            .input('consContact', sql.NVarChar, fields.consultant_contact || null)
            .input('devContact', sql.NVarChar, fields.developer_contact || null)
            .query(`
                INSERT INTO DevBoardCards (user_id, devops_project, work_item_id, title, description, work_item_type, priority, assigned_to, area_path, iteration_path, lane, auto_development, devops_state, customer_contact, consultant_contact, developer_contact, last_synced_at)
                OUTPUT INSERTED.*
                VALUES (@userId, @project, @wiId, @title, @description, @wiType, @priority, @assignedTo, @areaPath, @iterationPath, @lane, @autoDev, @devopsState, @custContact, @consContact, @devContact, GETUTCDATE())
            `);
        return result.recordset[0];
    }
}

export async function moveCard(cardId: string, lane: BoardLane, laneOrder?: number): Promise<DevBoardCard | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, cardId)
        .input('lane', sql.NVarChar, lane)
        .input('laneOrder', sql.Int, laneOrder ?? 0)
        .query(`
            UPDATE DevBoardCards
            SET lane = @lane,
                lane_order = @laneOrder,
                state_changed_at = CASE WHEN lane <> @lane THEN GETUTCDATE() ELSE state_changed_at END,
                updated_at = GETUTCDATE()
            OUTPUT INSERTED.*
            WHERE id = @id
        `);
    return result.recordset[0] || null;
}

export async function updateCardReminder(cardId: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, cardId)
        .query('UPDATE DevBoardCards SET last_reminder_at = GETUTCDATE() WHERE id = @id');
}

export async function incrementIterationCount(cardId: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, cardId)
        .query('UPDATE DevBoardCards SET iteration_count = ISNULL(iteration_count, 0) + 1 WHERE id = @id');
}

// =============================================
// EVENTS (Change Log)
// =============================================

export type CardEventType =
    | 'state_change'
    | 'field_change'
    | 'analysis'
    | 'automation'
    | 'comment_posted'
    | 'reminder'
    | 'optimizing_started'
    | 'uat_triggered'
    | 'prod_triggered'
    | 'auto_dev_triggered'
    | 'lane_change';

export interface CardEvent {
    id: string;
    card_id: string;
    event_type: CardEventType;
    field_name: string | null;
    from_value: string | null;
    to_value: string | null;
    source: string | null;
    actor: string | null;
    message: string | null;
    metadata: string | null;
    created_at: string;
}

export interface LogEventInput {
    cardId: string;
    eventType: CardEventType;
    fieldName?: string;
    fromValue?: string | null;
    toValue?: string | null;
    source?: 'devops' | 'board' | 'claude' | 'cron' | 'user';
    actor?: string;
    message?: string;
    metadata?: any;
}

export async function logCardEvent(input: LogEventInput): Promise<void> {
    try {
        const pool = await getPool();
        await pool.request()
            .input('cardId', sql.UniqueIdentifier, input.cardId)
            .input('eventType', sql.NVarChar, input.eventType)
            .input('fieldName', sql.NVarChar, input.fieldName || null)
            .input('fromValue', sql.NVarChar, input.fromValue ?? null)
            .input('toValue', sql.NVarChar, input.toValue ?? null)
            .input('source', sql.NVarChar, input.source || null)
            .input('actor', sql.NVarChar, input.actor || null)
            .input('message', sql.NVarChar, input.message || null)
            .input('metadata', sql.NVarChar, input.metadata ? JSON.stringify(input.metadata) : null)
            .query(`
                INSERT INTO DevBoardCardEvents (card_id, event_type, field_name, from_value, to_value, source, actor, message, metadata)
                VALUES (@cardId, @eventType, @fieldName, @fromValue, @toValue, @source, @actor, @message, @metadata)
            `);
    } catch (err: any) {
        // Don't crash the caller if logging fails
        console.warn('[logCardEvent] failed:', err.message);
    }
}

// =============================================
// WORKER (claim/complete/fail)
// =============================================

export async function getPendingCards(userEmail?: string): Promise<DevBoardCard[]> {
    const pool = await getPool();
    const request = pool.request();
    let where = `(automation_status = 'pending' OR (devops_state = 'Coding' AND automation_status IS NULL))`;
    if (userEmail) {
        request.input('userEmail', sql.NVarChar, userEmail);
        where += ` AND user_id = @userEmail`;
    }
    const result = await request.query(`
        SELECT * FROM DevBoardCards
        WHERE ${where}
        ORDER BY priority ASC, updated_at ASC
    `);
    return result.recordset;
}

/**
 * Atomically claim a card for a worker. Returns null if already claimed.
 */
export async function claimCard(cardId: string, workerId: string): Promise<DevBoardCard | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, cardId)
        .input('workerId', sql.NVarChar, workerId)
        .query(`
            UPDATE DevBoardCards
            SET automation_status = 'running',
                automation_started = GETUTCDATE(),
                worker_id = @workerId,
                claimed_at = GETUTCDATE(),
                updated_at = GETUTCDATE()
            OUTPUT INSERTED.*
            WHERE id = @id
              AND (automation_status IN ('pending') OR automation_status IS NULL)
              AND (worker_id IS NULL OR claimed_at < DATEADD(minute, -30, GETUTCDATE()))
        `);
    return result.recordset[0] || null;
}

export async function upsertWorker(workerId: string, hostname: string, metadata?: any): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('workerId', sql.NVarChar, workerId)
        .input('hostname', sql.NVarChar, hostname)
        .input('metadata', sql.NVarChar, metadata ? JSON.stringify(metadata) : null)
        .query(`
            MERGE DevBoardWorkers AS target
            USING (SELECT @workerId AS worker_id) AS src
            ON target.worker_id = src.worker_id
            WHEN MATCHED THEN
                UPDATE SET last_heartbeat = GETUTCDATE(), hostname = @hostname, metadata = @metadata
            WHEN NOT MATCHED THEN
                INSERT (worker_id, hostname, metadata) VALUES (@workerId, @hostname, @metadata);
        `);
}

export async function getCardEvents(cardId: string, limit: number = 100): Promise<CardEvent[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('cardId', sql.UniqueIdentifier, cardId)
        .input('limit', sql.Int, limit)
        .query(`
            SELECT TOP (@limit) * FROM DevBoardCardEvents
            WHERE card_id = @cardId
            ORDER BY created_at DESC
        `);
    return result.recordset;
}

export async function updateCardAutomation(
    cardId: string,
    fields: {
        automation_status?: string;
        automation_log?: string;
        automation_started?: Date;
        automation_finished?: Date;
        target_branch?: string;
        pr_url?: string;
        repo_url?: string;
        local_repo_path?: string;
        base_branch?: string;
    }
): Promise<DevBoardCard | null> {
    const pool = await getPool();
    const setClauses: string[] = ['updated_at = GETUTCDATE()'];
    const request = pool.request().input('id', sql.UniqueIdentifier, cardId);

    if (fields.automation_status !== undefined) { request.input('status', sql.NVarChar, fields.automation_status); setClauses.push('automation_status = @status'); }
    if (fields.automation_log !== undefined) { request.input('log', sql.NVarChar, fields.automation_log); setClauses.push('automation_log = @log'); }
    if (fields.automation_started !== undefined) { request.input('started', sql.DateTime2, fields.automation_started); setClauses.push('automation_started = @started'); }
    if (fields.automation_finished !== undefined) { request.input('finished', sql.DateTime2, fields.automation_finished); setClauses.push('automation_finished = @finished'); }
    if (fields.target_branch !== undefined) { request.input('branch', sql.NVarChar, fields.target_branch); setClauses.push('target_branch = @branch'); }
    if (fields.pr_url !== undefined) { request.input('prUrl', sql.NVarChar, fields.pr_url); setClauses.push('pr_url = @prUrl'); }
    if (fields.repo_url !== undefined) { request.input('repoUrl', sql.NVarChar, fields.repo_url); setClauses.push('repo_url = @repoUrl'); }
    if (fields.local_repo_path !== undefined) { request.input('localPath', sql.NVarChar, fields.local_repo_path); setClauses.push('local_repo_path = @localPath'); }
    if (fields.base_branch !== undefined) { request.input('baseBranch', sql.NVarChar, fields.base_branch); setClauses.push('base_branch = @baseBranch'); }

    const result = await request.query(`UPDATE DevBoardCards SET ${setClauses.join(', ')} OUTPUT INSERTED.* WHERE id = @id`);
    return result.recordset[0] || null;
}

export async function updateCardAnalysis(cardId: string, analysis: string): Promise<DevBoardCard | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, cardId)
        .input('analysis', sql.NVarChar, analysis)
        .query(`
            UPDATE DevBoardCards
            SET ai_analysis = @analysis, ai_analyzed_at = GETUTCDATE(), updated_at = GETUTCDATE()
            OUTPUT INSERTED.*
            WHERE id = @id
        `);
    return result.recordset[0] || null;
}

export async function deleteCard(cardId: string, userId: string): Promise<boolean> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, cardId)
        .input('userId', sql.NVarChar, userId)
        .query('DELETE FROM DevBoardCards WHERE id = @id AND user_id = @userId');
    return (result.rowsAffected[0] || 0) > 0;
}

// =============================================
// CONFIG
// =============================================

export async function getDevBoardConfig(userId: string): Promise<DevBoardConfig | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query('SELECT * FROM DevBoardConfig WHERE user_id = @userId');

    const row = result.recordset[0];
    if (!row) return null;

    return {
        ...row,
        watched_projects: row.watched_projects ? JSON.parse(row.watched_projects) : [],
        watched_work_item_types: row.watched_work_item_types ? JSON.parse(row.watched_work_item_types) : [],
        project_repo_map: row.project_repo_map ? JSON.parse(row.project_repo_map) : {},
    };
}

export async function upsertDevBoardConfig(userId: string, config: Partial<Omit<DevBoardConfig, 'id' | 'user_id'>>): Promise<DevBoardConfig> {
    const pool = await getPool();

    const watchedProjects = config.watched_projects ? JSON.stringify(config.watched_projects) : null;
    const watchedWorkItemTypes = config.watched_work_item_types ? JSON.stringify(config.watched_work_item_types) : null;
    const projectRepoMap = config.project_repo_map ? JSON.stringify(config.project_repo_map) : null;

    const existing = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query('SELECT id FROM DevBoardConfig WHERE user_id = @userId');

    if (existing.recordset.length > 0) {
        const setClauses: string[] = ['updated_at = GETUTCDATE()'];
        const request = pool.request().input('userId', sql.NVarChar, userId);

        if (watchedProjects !== null) { request.input('wp', sql.NVarChar, watchedProjects); setClauses.push('watched_projects = @wp'); }
        if (watchedWorkItemTypes !== null) { request.input('wwit', sql.NVarChar, watchedWorkItemTypes); setClauses.push('watched_work_item_types = @wwit'); }
        if (projectRepoMap !== null) { request.input('prm', sql.NVarChar, projectRepoMap); setClauses.push('project_repo_map = @prm'); }
        if (config.cron_enabled !== undefined) { request.input('ce', sql.Bit, config.cron_enabled); setClauses.push('cron_enabled = @ce'); }
        if (config.cron_interval_min !== undefined) { request.input('ci', sql.Int, config.cron_interval_min); setClauses.push('cron_interval_min = @ci'); }
        if (config.auto_analyze !== undefined) { request.input('aa', sql.Bit, config.auto_analyze); setClauses.push('auto_analyze = @aa'); }
        if (config.auto_start !== undefined) { request.input('as', sql.Bit, config.auto_start); setClauses.push('auto_start = @as'); }
        if (config.default_reviewer !== undefined) { request.input('dr', sql.NVarChar, config.default_reviewer); setClauses.push('default_reviewer = @dr'); }

        const result = await request.query(`UPDATE DevBoardConfig SET ${setClauses.join(', ')} OUTPUT INSERTED.* WHERE user_id = @userId`);
        const row = result.recordset[0];
        return { ...row, watched_projects: row.watched_projects ? JSON.parse(row.watched_projects) : [], watched_work_item_types: row.watched_work_item_types ? JSON.parse(row.watched_work_item_types) : [], project_repo_map: row.project_repo_map ? JSON.parse(row.project_repo_map) : {} };
    } else {
        const result = await pool.request()
            .input('userId', sql.NVarChar, userId)
            .input('wp', sql.NVarChar, watchedProjects || '[]')
            .input('wwit', sql.NVarChar, watchedWorkItemTypes || '[]')
            .input('prm', sql.NVarChar, projectRepoMap || '{}')
            .input('ce', sql.Bit, config.cron_enabled ?? false)
            .input('ci', sql.Int, config.cron_interval_min ?? 15)
            .input('aa', sql.Bit, config.auto_analyze ?? true)
            .input('as', sql.Bit, config.auto_start ?? false)
            .input('dr', sql.NVarChar, config.default_reviewer || null)
            .query(`
                INSERT INTO DevBoardConfig (user_id, watched_projects, watched_work_item_types, project_repo_map, cron_enabled, cron_interval_min, auto_analyze, auto_start, default_reviewer)
                OUTPUT INSERTED.*
                VALUES (@userId, @wp, @wwit, @prm, @ce, @ci, @aa, @as, @dr)
            `);
        const row = result.recordset[0];
        return { ...row, watched_projects: row.watched_projects ? JSON.parse(row.watched_projects) : [], watched_work_item_types: row.watched_work_item_types ? JSON.parse(row.watched_work_item_types) : [], project_repo_map: row.project_repo_map ? JSON.parse(row.project_repo_map) : {} };
    }
}
