import sql from "mssql";
import { getPool } from "./sql-client";

export type TranscriptSourceType = "vtt" | "docx" | "md" | "paste";
export type TranscriptIndexStatus = "pending" | "indexing" | "ready" | "failed";

export interface MeetingTranscript {
    id: string;
    title: string;
    customer_slug: string | null;
    index_name: string;
    occurred_at: string | null;
    source_type: TranscriptSourceType;
    original_filename: string | null;
    raw_text: string;
    summary: string | null;
    summary_generated_at: string | null;
    chunk_count: number;
    indexed_at: string | null;
    index_status: TranscriptIndexStatus;
    index_error: string | null;
    uploaded_by: string;
    created_at: string;
    updated_at: string;
}

export interface TranscriptInsert {
    title: string;
    customer_slug: string | null;
    index_name: string;
    occurred_at: string | null;
    source_type: TranscriptSourceType;
    original_filename: string | null;
    raw_text: string;
    uploaded_by: string;
}

export async function insertTranscript(input: TranscriptInsert): Promise<{ id: string }> {
    const pool = await getPool();
    const r = await pool.request()
        .input("title", sql.NVarChar(300), input.title)
        .input("customer_slug", sql.NVarChar(64), input.customer_slug)
        .input("index_name", sql.NVarChar(128), input.index_name)
        .input("occurred_at", sql.DateTime2, input.occurred_at)
        .input("source_type", sql.NVarChar(32), input.source_type)
        .input("original_filename", sql.NVarChar(500), input.original_filename)
        .input("raw_text", sql.NVarChar(sql.MAX), input.raw_text)
        .input("uploaded_by", sql.NVarChar(255), input.uploaded_by)
        .query(`
            INSERT INTO MeetingTranscripts
                (title, customer_slug, index_name, occurred_at, source_type,
                 original_filename, raw_text, uploaded_by)
            OUTPUT INSERTED.id
            VALUES
                (@title, @customer_slug, @index_name, @occurred_at, @source_type,
                 @original_filename, @raw_text, @uploaded_by)
        `);
    return { id: r.recordset[0].id };
}

export async function getTranscriptById(id: string): Promise<MeetingTranscript | null> {
    const pool = await getPool();
    const r = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`SELECT TOP 1 * FROM MeetingTranscripts WHERE id = @id`);
    return r.recordset[0] ?? null;
}

export interface TranscriptListFilter {
    customer_slug?: string | null;  // null means "customer-less"; undefined means no filter
    customer_slugs_in?: string[];   // Whitelist (for non-admin permission filters)
    include_orphan?: boolean;       // if customer_slugs_in set, whether to include NULL transcripts
    from?: string;                  // ISO datetime, occurred_at >=
    to?: string;                    // ISO datetime, occurred_at <=
    q?: string;                     // Title substring, LIKE
    limit?: number;                 // default 100
    offset?: number;                // default 0
}

export async function listTranscripts(f: TranscriptListFilter = {}): Promise<MeetingTranscript[]> {
    const pool = await getPool();
    const req = pool.request();

    const where: string[] = [];

    if (f.customer_slug !== undefined) {
        if (f.customer_slug === null) {
            where.push("customer_slug IS NULL");
        } else {
            req.input("cslug", sql.NVarChar(64), f.customer_slug);
            where.push("customer_slug = @cslug");
        }
    }

    if (f.customer_slugs_in && f.customer_slugs_in.length > 0) {
        const params = f.customer_slugs_in.map((s, i) => {
            req.input(`csi${i}`, sql.NVarChar(64), s);
            return `@csi${i}`;
        });
        const orphan = f.include_orphan ? " OR customer_slug IS NULL" : "";
        where.push(`(customer_slug IN (${params.join(",")})${orphan})`);
    } else if (f.include_orphan) {
        where.push("customer_slug IS NULL");
    }

    if (f.from) {
        req.input("from", sql.DateTime2, f.from);
        where.push("occurred_at >= @from");
    }
    if (f.to) {
        req.input("to", sql.DateTime2, f.to);
        where.push("occurred_at <= @to");
    }
    if (f.q) {
        req.input("q", sql.NVarChar(300), `%${f.q}%`);
        where.push("title LIKE @q");
    }

    const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
    const offset = Math.max(f.offset ?? 0, 0);
    req.input("limit", sql.Int, limit);
    req.input("offset", sql.Int, offset);

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const r = await req.query(`
        SELECT * FROM MeetingTranscripts
        ${whereSql}
        ORDER BY ISNULL(occurred_at, created_at) DESC
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
    `);
    return r.recordset;
}

export interface TranscriptPatch {
    title?: string;
    customer_slug?: string | null;
    index_name?: string;           // set by caller if customer_slug changes → reindex path
    occurred_at?: string | null;
    raw_text?: string;
}

export async function patchTranscript(id: string, p: TranscriptPatch): Promise<void> {
    const pool = await getPool();
    const req = pool.request().input("id", sql.UniqueIdentifier, id);
    const sets: string[] = [];

    if (p.title !== undefined) {
        req.input("title", sql.NVarChar(300), p.title);
        sets.push("title=@title");
    }
    if (p.customer_slug !== undefined) {
        req.input("cslug", sql.NVarChar(64), p.customer_slug);
        sets.push("customer_slug=@cslug");
    }
    if (p.index_name !== undefined) {
        req.input("iname", sql.NVarChar(128), p.index_name);
        sets.push("index_name=@iname");
    }
    if (p.occurred_at !== undefined) {
        req.input("occ", sql.DateTime2, p.occurred_at);
        sets.push("occurred_at=@occ");
    }
    if (p.raw_text !== undefined) {
        req.input("raw", sql.NVarChar(sql.MAX), p.raw_text);
        sets.push("raw_text=@raw");
    }

    if (sets.length === 0) {
        return;
    }

    sets.push("updated_at=GETUTCDATE()");
    await req.query(`UPDATE MeetingTranscripts SET ${sets.join(", ")} WHERE id=@id`);
}

export async function deleteTranscript(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`DELETE FROM MeetingTranscripts WHERE id=@id`);
}

export async function setIndexStatus(
    id: string,
    status: TranscriptIndexStatus,
    opts: { error?: string | null; chunkCount?: number; indexedAt?: string | null } = {},
): Promise<void> {
    const pool = await getPool();
    const req = pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("status", sql.NVarChar(16), status);
    const sets = ["index_status=@status", "updated_at=GETUTCDATE()"];

    if (opts.error !== undefined) {
        req.input("err", sql.NVarChar(sql.MAX), opts.error);
        sets.push("index_error=@err");
    }
    if (opts.chunkCount !== undefined) {
        req.input("cc", sql.Int, opts.chunkCount);
        sets.push("chunk_count=@cc");
    }
    if (opts.indexedAt !== undefined) {
        req.input("iat", sql.DateTime2, opts.indexedAt);
        sets.push("indexed_at=@iat");
    }

    await req.query(`UPDATE MeetingTranscripts SET ${sets.join(", ")} WHERE id=@id`);
}

export async function setSummary(id: string, summary: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("s", sql.NVarChar(sql.MAX), summary)
        .query(`UPDATE MeetingTranscripts SET summary=@s, summary_generated_at=GETUTCDATE(), updated_at=GETUTCDATE() WHERE id=@id`);
}
