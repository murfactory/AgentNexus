import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { DocTemplate, DocumentType, Placeholder } from "./types";

function parseJson<T>(value: string | null, fallback: T): T {
    if (!value) return fallback;
    try { return JSON.parse(value); } catch { return fallback; }
}

interface TemplateRow {
    id: string;
    name: string;
    document_type: string;
    file_name: string;
    placeholders: string | null;
    created_by: string;
    created_at: Date | string;
    updated_at: Date | string;
    is_active: boolean | number;
}

function rowToTemplate(row: TemplateRow): DocTemplate {
    return {
        id: row.id,
        name: row.name,
        documentType: row.document_type as DocumentType,
        fileName: row.file_name,
        placeholders: parseJson<Placeholder[]>(row.placeholders, []),
        createdBy: row.created_by,
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
        isActive: !!row.is_active,
    };
}

export async function listTemplates(includeInactive = false): Promise<DocTemplate[]> {
    const pool = await getPool();
    const where = includeInactive ? "" : "WHERE is_active = 1";
    const result = await pool.request().query(`
        SELECT id, name, document_type, file_name, placeholders, created_by, created_at, updated_at, is_active
        FROM doc_templates
        ${where}
        ORDER BY document_type, name
    `);
    return result.recordset.map(rowToTemplate);
}

export async function getTemplate(id: string): Promise<DocTemplate | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`
            SELECT id, name, document_type, file_name, placeholders, created_by, created_at, updated_at, is_active
            FROM doc_templates
            WHERE id = @id
        `);
    const row = result.recordset[0];
    return row ? rowToTemplate(row) : null;
}

export async function getTemplateFileBuffer(id: string): Promise<Buffer | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT template_file FROM doc_templates WHERE id = @id AND is_active = 1");
    const row = result.recordset[0];
    return row?.template_file ? Buffer.from(row.template_file) : null;
}

export interface CreateTemplateInput {
    name: string;
    documentType: DocumentType;
    fileBuffer: Buffer;
    fileName: string;
    placeholders: Placeholder[];
    createdBy: string;
}

export async function createTemplate(input: CreateTemplateInput): Promise<DocTemplate> {
    const pool = await getPool();
    const id = crypto.randomUUID();
    await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("name", sql.NVarChar(200), input.name)
        .input("documentType", sql.NVarChar(10), input.documentType)
        .input("templateFile", sql.VarBinary(sql.MAX), input.fileBuffer)
        .input("fileName", sql.NVarChar(500), input.fileName)
        .input("placeholders", sql.NVarChar(sql.MAX), JSON.stringify(input.placeholders))
        .input("createdBy", sql.NVarChar(255), input.createdBy)
        .query(`
            INSERT INTO doc_templates (id, name, document_type, template_file, file_name, placeholders, created_by)
            VALUES (@id, @name, @documentType, @templateFile, @fileName, @placeholders, @createdBy)
        `);
    const created = await getTemplate(id);
    if (!created) throw new Error("Template insert failed");
    return created;
}

export interface UpdateTemplateInput {
    name?: string;
    placeholders?: Placeholder[];
    isActive?: boolean;
}

export async function updateTemplate(id: string, input: UpdateTemplateInput): Promise<DocTemplate | null> {
    const pool = await getPool();
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const req = pool.request().input("id", sql.UniqueIdentifier, id);

    if (input.name !== undefined) {
        sets.push("name = @name");
        req.input("name", sql.NVarChar(200), input.name);
    }
    if (input.placeholders !== undefined) {
        sets.push("placeholders = @placeholders");
        req.input("placeholders", sql.NVarChar(sql.MAX), JSON.stringify(input.placeholders));
    }
    if (input.isActive !== undefined) {
        sets.push("is_active = @isActive");
        req.input("isActive", sql.Bit, input.isActive ? 1 : 0);
    }

    await req.query(`UPDATE doc_templates SET ${sets.join(", ")} WHERE id = @id`);
    return getTemplate(id);
}

export async function deleteTemplate(id: string): Promise<boolean> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("UPDATE doc_templates SET is_active = 0, updated_at = GETUTCDATE() WHERE id = @id");
    return result.rowsAffected[0] > 0;
}
