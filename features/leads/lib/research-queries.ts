import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { UserContext } from "./types";
import { canEditLead, canSeeLead } from "./access";

export type ResearchReportMeta = {
    id: string;
    lead_id: string;
    status: "queued" | "running" | "done" | "failed";
    model: string | null;
    error_message: string | null;
    generated_by: number;
    generated_at: string;
};

export type ResearchReportFull = ResearchReportMeta & {
    structured_json: string | null;
    narrative_md: string | null;
    flow_run_id: string | null;
};

function toIso(v: unknown): string {
    if (v == null) return "";
    if (v instanceof Date) return v.toISOString();
    return String(v);
}

async function requireLeadAccess(leadId: string, user: UserContext, needEdit: boolean) {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, leadId)
        .query("SELECT owner_user_id, is_private FROM Leads WHERE id = @id");
    if (res.recordset.length === 0) throw new Error("NOT_FOUND");
    const row = res.recordset[0];
    const lead = { owner_user_id: row.owner_user_id, is_private: !!row.is_private };
    if (needEdit) {
        if (!canEditLead(lead, user)) throw new Error("FORBIDDEN");
    } else {
        if (!canSeeLead(lead, user)) throw new Error("NOT_FOUND");
    }
    return lead;
}

export async function listResearchReports(leadId: string, user: UserContext): Promise<ResearchReportMeta[]> {
    await requireLeadAccess(leadId, user, false);
    const pool = await getPool();
    const res = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query(`
            SELECT id, lead_id, status, model, error_message, generated_by, generated_at
            FROM LeadResearchReports
            WHERE lead_id = @lead_id
            ORDER BY generated_at DESC
        `);
    return res.recordset.map(r => ({
        id: r.id,
        lead_id: r.lead_id,
        status: r.status,
        model: r.model,
        error_message: r.error_message,
        generated_by: r.generated_by,
        generated_at: toIso(r.generated_at),
    }));
}

export async function getResearchReport(leadId: string, reportId: string, user: UserContext): Promise<ResearchReportFull | null> {
    await requireLeadAccess(leadId, user, false);
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, reportId)
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query("SELECT * FROM LeadResearchReports WHERE id = @id AND lead_id = @lead_id");
    if (res.recordset.length === 0) return null;
    const r = res.recordset[0];
    return {
        id: r.id,
        lead_id: r.lead_id,
        status: r.status,
        model: r.model,
        error_message: r.error_message,
        generated_by: r.generated_by,
        generated_at: toIso(r.generated_at),
        structured_json: r.structured_json,
        narrative_md: r.narrative_md,
        flow_run_id: r.flow_run_id,
    };
}

export async function createResearchReport(leadId: string, user: UserContext, modelId: string): Promise<string> {
    await requireLeadAccess(leadId, user, true);
    const pool = await getPool();
    const res = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .input("status", sql.NVarChar, "queued")
        .input("model", sql.NVarChar, modelId)
        .input("generated_by", sql.Int, user.id)
        .query(`
            INSERT INTO LeadResearchReports (lead_id, status, model, generated_by)
            OUTPUT INSERTED.id
            VALUES (@lead_id, @status, @model, @generated_by)
        `);
    return res.recordset[0].id;
}

export async function markResearchRunning(reportId: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("id", sql.UniqueIdentifier, reportId)
        .input("status", sql.NVarChar, "running")
        .query("UPDATE LeadResearchReports SET status = @status WHERE id = @id");
}

export async function saveResearchReport(
    reportId: string,
    structuredJson: string,
    narrativeMd: string,
    model: string
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("id", sql.UniqueIdentifier, reportId)
        .input("structured_json", sql.NVarChar, structuredJson)
        .input("narrative_md", sql.NVarChar, narrativeMd)
        .input("model", sql.NVarChar, model)
        .input("status", sql.NVarChar, "done")
        .query(`
            UPDATE LeadResearchReports
            SET structured_json = @structured_json, narrative_md = @narrative_md,
                model = @model, status = @status
            WHERE id = @id
        `);
}

export async function markResearchFailed(reportId: string, errorMessage: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("id", sql.UniqueIdentifier, reportId)
        .input("status", sql.NVarChar, "failed")
        .input("error_message", sql.NVarChar, errorMessage.slice(0, 4000))
        .query("UPDATE LeadResearchReports SET status = @status, error_message = @error_message WHERE id = @id");
}
