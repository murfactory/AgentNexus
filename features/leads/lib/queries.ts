import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type {
    Lead, LeadDetail, LeadListItem, LeadContact,
    LeadStageHistoryEntry, UserContext
} from "./types";
import type { StageNum, CloseReason } from "./stages";
import { canSeeLead, canEditLead } from "./access";

function toIso(v: unknown): string | null {
    if (v == null) return null;
    if (v instanceof Date) return v.toISOString();
    return String(v);
}

function rowToLead(r: any): Lead {
    return {
        id: r.id,
        company_name: r.company_name,
        website: r.website,
        industry: r.industry,
        employee_range: r.employee_range,
        country: r.country,
        hq_city: r.hq_city,
        stage: r.stage as StageNum,
        close_reason: (r.close_reason ?? null) as CloseReason | null,
        owner_user_id: r.owner_user_id,
        is_private: !!r.is_private,
        notes_md: r.notes_md,
        enrichment_json: r.enrichment_json,
        enriched_at: toIso(r.enriched_at),
        created_by: r.created_by,
        created_at: toIso(r.created_at) ?? "",
        updated_at: toIso(r.updated_at) ?? "",
    };
}

export type ListFilter = {
    stage?: StageNum;
    ownerUserId?: number | "me";
    q?: string;
};

export async function listLeads(user: UserContext, filter: ListFilter): Promise<LeadListItem[]> {
    const pool = await getPool();
    const req = pool.request();

    const where: string[] = [];

    if (user.role !== "admin") {
        where.push("(l.is_private = 0 OR l.owner_user_id = @selfId)");
        req.input("selfId", sql.Int, user.id);
    }

    if (filter.stage !== undefined) {
        where.push("l.stage = @stage");
        req.input("stage", sql.TinyInt, filter.stage);
    }
    if (filter.ownerUserId !== undefined) {
        const id = filter.ownerUserId === "me" ? user.id : filter.ownerUserId;
        where.push("l.owner_user_id = @ownerId");
        req.input("ownerId", sql.Int, id);
    }
    if (filter.q) {
        where.push("(l.company_name LIKE @q OR l.notes_md LIKE @q)");
        req.input("q", sql.NVarChar, `%${filter.q}%`);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const result = await req.query(`
        SELECT l.*, u.name AS owner_name,
               (SELECT TOP 1 c.name FROM LeadContacts c WHERE c.lead_id = l.id AND c.is_primary = 1) AS primary_contact_name
        FROM Leads l
        JOIN WorkspaceUsers u ON u.id = l.owner_user_id
        ${whereSql}
        ORDER BY l.updated_at DESC
    `);

    return result.recordset.map(r => ({
        ...rowToLead(r),
        owner_name: r.owner_name,
        primary_contact_name: r.primary_contact_name ?? null,
    }));
}

export async function getLeadById(id: string, user: UserContext): Promise<LeadDetail | null> {
    const pool = await getPool();
    const leadRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`
            SELECT l.*, u.name AS owner_name
            FROM Leads l
            JOIN WorkspaceUsers u ON u.id = l.owner_user_id
            WHERE l.id = @id
        `);
    if (leadRes.recordset.length === 0) return null;
    const row = leadRes.recordset[0];
    const lead = rowToLead(row);
    if (!canSeeLead(lead, user)) return null;

    const contactsRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`SELECT * FROM LeadContacts WHERE lead_id = @id ORDER BY is_primary DESC, created_at ASC`);

    const historyRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`
            SELECT h.id, h.lead_id, h.from_stage, h.to_stage, h.close_reason,
                   h.changed_by, h.changed_at, u.name AS changed_by_name
            FROM LeadStageHistory h
            LEFT JOIN WorkspaceUsers u ON u.id = h.changed_by
            WHERE h.lead_id = @id
            ORDER BY h.changed_at DESC
        `);

    return {
        ...lead,
        owner_name: row.owner_name,
        contacts: contactsRes.recordset.map(c => ({
            ...c,
            is_primary: !!c.is_primary,
            created_at: toIso(c.created_at) ?? "",
            updated_at: toIso(c.updated_at) ?? "",
        })) as LeadContact[],
        stage_history: historyRes.recordset.map(h => ({
            ...h,
            changed_at: toIso(h.changed_at) ?? "",
        })) as LeadStageHistoryEntry[],
    };
}

export type CreateLeadInput = {
    company_name: string;
    website?: string | null;
    industry?: string | null;
    owner_user_id?: number;
    is_private?: boolean;
    primary_contact?: { name: string; role?: string | null; email?: string | null; phone?: string | null };
};

export async function createLead(input: CreateLeadInput, user: UserContext): Promise<Lead> {
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        const ownerId = input.owner_user_id ?? user.id;
        const leadRes = await new sql.Request(tx)
            .input("company_name", sql.NVarChar, input.company_name)
            .input("website", sql.NVarChar, input.website ?? null)
            .input("industry", sql.NVarChar, input.industry ?? null)
            .input("owner_user_id", sql.Int, ownerId)
            .input("is_private", sql.Bit, input.is_private ? 1 : 0)
            .input("created_by", sql.Int, user.id)
            .query(`
                INSERT INTO Leads (company_name, website, industry, owner_user_id, is_private, created_by)
                OUTPUT INSERTED.*
                VALUES (@company_name, @website, @industry, @owner_user_id, @is_private, @created_by)
            `);
        const row = leadRes.recordset[0];

        await new sql.Request(tx)
            .input("lead_id", sql.UniqueIdentifier, row.id)
            .input("to_stage", sql.TinyInt, 0)
            .input("changed_by", sql.Int, user.id)
            .query(`
                INSERT INTO LeadStageHistory (lead_id, from_stage, to_stage, changed_by)
                VALUES (@lead_id, NULL, @to_stage, @changed_by)
            `);

        if (input.primary_contact?.name) {
            await new sql.Request(tx)
                .input("lead_id", sql.UniqueIdentifier, row.id)
                .input("name", sql.NVarChar, input.primary_contact.name)
                .input("role", sql.NVarChar, input.primary_contact.role ?? null)
                .input("email", sql.NVarChar, input.primary_contact.email ?? null)
                .input("phone", sql.NVarChar, input.primary_contact.phone ?? null)
                .query(`
                    INSERT INTO LeadContacts (lead_id, name, role, email, phone, is_primary)
                    VALUES (@lead_id, @name, @role, @email, @phone, 1)
                `);
        }

        await tx.commit();
        return rowToLead(row);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export type UpdateLeadInput = Partial<Pick<Lead,
    "company_name" | "website" | "industry" | "employee_range" | "country" | "hq_city" |
    "is_private" | "notes_md" | "owner_user_id"
>>;

export async function updateLead(id: string, input: UpdateLeadInput, user: UserContext): Promise<Lead | null> {
    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT * FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return null;
    const existing = rowToLead(existingRes.recordset[0]);
    if (!canEditLead(existing, user)) throw new Error("FORBIDDEN");

    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const req = pool.request().input("id", sql.UniqueIdentifier, id);

    if (input.company_name !== undefined) { sets.push("company_name = @company_name"); req.input("company_name", sql.NVarChar, input.company_name); }
    if (input.website !== undefined) { sets.push("website = @website"); req.input("website", sql.NVarChar, input.website); }
    if (input.industry !== undefined) { sets.push("industry = @industry"); req.input("industry", sql.NVarChar, input.industry); }
    if (input.employee_range !== undefined) { sets.push("employee_range = @employee_range"); req.input("employee_range", sql.NVarChar, input.employee_range); }
    if (input.country !== undefined) { sets.push("country = @country"); req.input("country", sql.NVarChar, input.country); }
    if (input.hq_city !== undefined) { sets.push("hq_city = @hq_city"); req.input("hq_city", sql.NVarChar, input.hq_city); }
    if (input.notes_md !== undefined) { sets.push("notes_md = @notes_md"); req.input("notes_md", sql.NVarChar, input.notes_md); }
    if (input.is_private !== undefined) { sets.push("is_private = @is_private"); req.input("is_private", sql.Bit, input.is_private ? 1 : 0); }
    if (input.owner_user_id !== undefined && (user.role === "admin" || existing.owner_user_id === user.id)) {
        sets.push("owner_user_id = @owner_user_id"); req.input("owner_user_id", sql.Int, input.owner_user_id);
    }

    const res = await req.query(`UPDATE Leads SET ${sets.join(", ")} OUTPUT INSERTED.* WHERE id = @id`);
    return rowToLead(res.recordset[0]);
}

export async function deleteLead(id: string, user: UserContext): Promise<boolean> {
    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT owner_user_id FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return false;
    if (!canEditLead({ owner_user_id: existingRes.recordset[0].owner_user_id }, user)) throw new Error("FORBIDDEN");
    await pool.request().input("id", sql.UniqueIdentifier, id).query("DELETE FROM Leads WHERE id = @id");
    return true;
}

export async function changeStage(
    id: string,
    toStage: StageNum,
    closeReason: CloseReason | null,
    user: UserContext
): Promise<Lead | null> {
    if (toStage === 9 && closeReason !== null && !["Lost", "Withdrawn", "NoDecision"].includes(closeReason)) {
        throw new Error("INVALID_CLOSE_REASON");
    }
    if (toStage !== 9 && closeReason !== null) {
        throw new Error("CLOSE_REASON_NOT_ALLOWED");
    }

    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT * FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return null;
    const existing = rowToLead(existingRes.recordset[0]);
    if (!canEditLead(existing, user)) throw new Error("FORBIDDEN");
    if (existing.stage === toStage && existing.close_reason === closeReason) return existing;

    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        const updateRes = await new sql.Request(tx)
            .input("id", sql.UniqueIdentifier, id)
            .input("stage", sql.TinyInt, toStage)
            .input("close_reason", sql.NVarChar, toStage === 9 ? closeReason : null)
            .query(`
                UPDATE Leads
                SET stage = @stage, close_reason = @close_reason, updated_at = GETUTCDATE()
                OUTPUT INSERTED.*
                WHERE id = @id
            `);
        await new sql.Request(tx)
            .input("lead_id", sql.UniqueIdentifier, id)
            .input("from_stage", sql.TinyInt, existing.stage)
            .input("to_stage", sql.TinyInt, toStage)
            .input("close_reason", sql.NVarChar, toStage === 9 ? closeReason : null)
            .input("changed_by", sql.Int, user.id)
            .query(`
                INSERT INTO LeadStageHistory (lead_id, from_stage, to_stage, close_reason, changed_by)
                VALUES (@lead_id, @from_stage, @to_stage, @close_reason, @changed_by)
            `);
        await tx.commit();
        return rowToLead(updateRes.recordset[0]);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export async function patchEnrichment(
    leadId: string,
    fields: {
        industry?: string | null;
        employee_range?: string | null;
        country?: string | null;
        hq_city?: string | null;
        website?: string | null;
    },
    rawJson: string,
    user: UserContext,
    forceOverwrite: boolean = false
): Promise<Lead | null> {
    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, leadId)
        .query("SELECT * FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return null;
    const existing = rowToLead(existingRes.recordset[0]);
    if (!canEditLead(existing, user)) throw new Error("FORBIDDEN");

    const sets: string[] = ["enrichment_json = @enrichment_json", "enriched_at = GETUTCDATE()", "updated_at = GETUTCDATE()"];
    const req = pool.request()
        .input("id", sql.UniqueIdentifier, leadId)
        .input("enrichment_json", sql.NVarChar, rawJson);

    const addIfEmpty = (col: "industry" | "employee_range" | "country" | "hq_city" | "website", val: string | null | undefined, current: string | null) => {
        if (val === undefined || val === null) return;
        if (!forceOverwrite && current !== null && current !== "") return;
        sets.push(`${col} = @${col}`);
        req.input(col, sql.NVarChar, val);
    };
    addIfEmpty("industry", fields.industry, existing.industry);
    addIfEmpty("employee_range", fields.employee_range, existing.employee_range);
    addIfEmpty("country", fields.country, existing.country);
    addIfEmpty("hq_city", fields.hq_city, existing.hq_city);
    addIfEmpty("website", fields.website, existing.website);

    const res = await req.query(`UPDATE Leads SET ${sets.join(", ")} OUTPUT INSERTED.* WHERE id = @id`);
    return rowToLead(res.recordset[0]);
}

export async function upsertPrimaryContact(
    leadId: string,
    input: { name: string; role?: string | null; email?: string | null; phone?: string | null },
    user: UserContext
): Promise<LeadContact> {
    const pool = await getPool();
    const existingLeadRes = await pool.request()
        .input("id", sql.UniqueIdentifier, leadId)
        .query("SELECT owner_user_id FROM Leads WHERE id = @id");
    if (existingLeadRes.recordset.length === 0) throw new Error("NOT_FOUND");
    if (!canEditLead({ owner_user_id: existingLeadRes.recordset[0].owner_user_id }, user)) throw new Error("FORBIDDEN");

    const existingRes = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query("SELECT TOP 1 * FROM LeadContacts WHERE lead_id = @lead_id AND is_primary = 1");

    if (existingRes.recordset.length > 0) {
        const existing = existingRes.recordset[0];
        const res = await pool.request()
            .input("id", sql.UniqueIdentifier, existing.id)
            .input("name", sql.NVarChar, input.name)
            .input("role", sql.NVarChar, input.role ?? null)
            .input("email", sql.NVarChar, input.email ?? null)
            .input("phone", sql.NVarChar, input.phone ?? null)
            .query(`
                UPDATE LeadContacts
                SET name = @name, role = @role, email = @email, phone = @phone, updated_at = GETUTCDATE()
                OUTPUT INSERTED.*
                WHERE id = @id
            `);
        const row = res.recordset[0];
        return {
            ...row,
            is_primary: !!row.is_primary,
            created_at: toIso(row.created_at) ?? "",
            updated_at: toIso(row.updated_at) ?? "",
        } as LeadContact;
    }
    const res = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .input("name", sql.NVarChar, input.name)
        .input("role", sql.NVarChar, input.role ?? null)
        .input("email", sql.NVarChar, input.email ?? null)
        .input("phone", sql.NVarChar, input.phone ?? null)
        .query(`
            INSERT INTO LeadContacts (lead_id, name, role, email, phone, is_primary)
            OUTPUT INSERTED.*
            VALUES (@lead_id, @name, @role, @email, @phone, 1)
        `);
    const row = res.recordset[0];
    return {
        ...row,
        is_primary: !!row.is_primary,
        created_at: toIso(row.created_at) ?? "",
        updated_at: toIso(row.updated_at) ?? "",
    } as LeadContact;
}
