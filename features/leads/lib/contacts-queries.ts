import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { LeadContact, UserContext } from "./types";
import { canEditLead, canSeeLead } from "./access";

function toIso(v: unknown): string {
    if (v == null) return "";
    if (v instanceof Date) return v.toISOString();
    return String(v);
}

function rowToContact(r: any): LeadContact {
    return {
        id: r.id,
        lead_id: r.lead_id,
        name: r.name,
        role: r.role,
        email: r.email,
        phone: r.phone,
        linkedin: r.linkedin,
        is_primary: !!r.is_primary,
        note: r.note,
        created_at: toIso(r.created_at),
        updated_at: toIso(r.updated_at),
    };
}

async function requireLeadAccess(leadId: string, user: UserContext, needEdit: boolean = false) {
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

export async function listContacts(leadId: string, user: UserContext): Promise<LeadContact[]> {
    await requireLeadAccess(leadId, user, false);
    const pool = await getPool();
    const res = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query("SELECT * FROM LeadContacts WHERE lead_id = @lead_id ORDER BY is_primary DESC, created_at ASC");
    return res.recordset.map(rowToContact);
}

export type CreateContactInput = {
    name: string;
    role?: string | null;
    email?: string | null;
    phone?: string | null;
    linkedin?: string | null;
    is_primary?: boolean;
    note?: string | null;
};

export async function createContact(leadId: string, input: CreateContactInput, user: UserContext): Promise<LeadContact> {
    await requireLeadAccess(leadId, user, true);
    const pool = await getPool();

    // Check if any primary exists — if not, force is_primary=1 on first contact
    const existingRes = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query("SELECT COUNT(*) AS n, SUM(CASE WHEN is_primary = 1 THEN 1 ELSE 0 END) AS primaries FROM LeadContacts WHERE lead_id = @lead_id");
    const existingCount = existingRes.recordset[0].n as number;
    const existingPrimaries = (existingRes.recordset[0].primaries as number) ?? 0;
    const makePrimary = !!input.is_primary || existingCount === 0 || existingPrimaries === 0;

    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        if (makePrimary) {
            await new sql.Request(tx)
                .input("lead_id", sql.UniqueIdentifier, leadId)
                .query("UPDATE LeadContacts SET is_primary = 0, updated_at = GETUTCDATE() WHERE lead_id = @lead_id AND is_primary = 1");
        }
        const res = await new sql.Request(tx)
            .input("lead_id", sql.UniqueIdentifier, leadId)
            .input("name", sql.NVarChar, input.name)
            .input("role", sql.NVarChar, input.role ?? null)
            .input("email", sql.NVarChar, input.email ?? null)
            .input("phone", sql.NVarChar, input.phone ?? null)
            .input("linkedin", sql.NVarChar, input.linkedin ?? null)
            .input("is_primary", sql.Bit, makePrimary ? 1 : 0)
            .input("note", sql.NVarChar, input.note ?? null)
            .query(`
                INSERT INTO LeadContacts (lead_id, name, role, email, phone, linkedin, is_primary, note)
                OUTPUT INSERTED.*
                VALUES (@lead_id, @name, @role, @email, @phone, @linkedin, @is_primary, @note)
            `);
        await tx.commit();
        return rowToContact(res.recordset[0]);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export type UpdateContactInput = Partial<CreateContactInput>;

export async function updateContact(
    leadId: string,
    contactId: string,
    input: UpdateContactInput,
    user: UserContext
): Promise<LeadContact | null> {
    await requireLeadAccess(leadId, user, true);
    const pool = await getPool();

    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, contactId)
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query("SELECT * FROM LeadContacts WHERE id = @id AND lead_id = @lead_id");
    if (existingRes.recordset.length === 0) return null;

    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        // If promoting to primary, demote all others first
        if (input.is_primary === true) {
            await new sql.Request(tx)
                .input("lead_id", sql.UniqueIdentifier, leadId)
                .input("contact_id", sql.UniqueIdentifier, contactId)
                .query("UPDATE LeadContacts SET is_primary = 0, updated_at = GETUTCDATE() WHERE lead_id = @lead_id AND id <> @contact_id AND is_primary = 1");
        }

        const sets: string[] = ["updated_at = GETUTCDATE()"];
        const req = new sql.Request(tx)
            .input("id", sql.UniqueIdentifier, contactId)
            .input("lead_id", sql.UniqueIdentifier, leadId);
        const addField = (col: string, type: any, val: unknown) => {
            if (val === undefined) return;
            sets.push(`${col} = @${col}`);
            req.input(col, type, val ?? null);
        };
        addField("name", sql.NVarChar, input.name);
        addField("role", sql.NVarChar, input.role);
        addField("email", sql.NVarChar, input.email);
        addField("phone", sql.NVarChar, input.phone);
        addField("linkedin", sql.NVarChar, input.linkedin);
        addField("note", sql.NVarChar, input.note);
        if (input.is_primary !== undefined) {
            sets.push("is_primary = @is_primary");
            req.input("is_primary", sql.Bit, input.is_primary ? 1 : 0);
        }

        const res = await req.query(`
            UPDATE LeadContacts SET ${sets.join(", ")}
            OUTPUT INSERTED.*
            WHERE id = @id AND lead_id = @lead_id
        `);

        await tx.commit();
        return res.recordset.length > 0 ? rowToContact(res.recordset[0]) : null;
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export async function deleteContact(leadId: string, contactId: string, user: UserContext): Promise<boolean> {
    await requireLeadAccess(leadId, user, true);
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, contactId)
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query("DELETE FROM LeadContacts OUTPUT DELETED.id WHERE id = @id AND lead_id = @lead_id");
    return res.recordset.length > 0;
}
