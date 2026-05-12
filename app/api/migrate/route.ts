import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";
import fs from "fs";
import path from "path";

export const runtime = "nodejs";

interface BatchResult {
    index: number;
    status: "ok" | "error";
    error?: string;
    lineNumber?: number;
    preview?: string;
}

interface FileResult {
    file: string;
    file_status: "ok" | "partial" | "error";
    batches: BatchResult[];
}

/**
 * POST /api/migrate
 * Runs all SQL migrations in order against the current database.
 *
 * Each file is split on `GO` markers and every batch runs in its own request.
 * On error within a batch, we log the failure (with line number when the driver
 * provides one) and continue with the next batch — idempotent migrations make
 * partial progress safe and let us see every problem in a single round-trip.
 *
 * Protected by AUTH_SECRET. Optional `?file=045_xxx.sql` runs only that file
 * (useful for diagnosing one migration without re-running the whole stack).
 */
export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => ({}));
    const secret = body.secret || req.headers.get("x-migrate-secret");

    if (secret !== process.env.AUTH_SECRET) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const pool = await getPool();
        const migrationsDir = path.join(process.cwd(), "shared", "lib", "db", "migrations");
        const fileFilter = req.nextUrl.searchParams.get("file");

        let files: string[];
        try {
            files = fs.readdirSync(migrationsDir)
                .filter(f => f.endsWith(".sql"))
                .filter(f => !fileFilter || f === fileFilter)
                .sort();
        } catch {
            return NextResponse.json({ error: "Migrations directory not found", path: migrationsDir }, { status: 500 });
        }

        const results: FileResult[] = [];

        for (const file of files) {
            const filePath = path.join(migrationsDir, file);
            const sqlContent = fs.readFileSync(filePath, "utf-8");

            const batches = sqlContent
                .split(/^\s*GO\s*$/gim)
                .map(b => b.trim())
                .filter(b => b.length > 0);

            const batchResults: BatchResult[] = [];
            for (let i = 0; i < batches.length; i++) {
                const batch = batches[i];
                try {
                    await pool.request().query(batch);
                    batchResults.push({ index: i, status: "ok" });
                } catch (err: unknown) {
                    const e = err as { message?: string; lineNumber?: number };
                    const preview = batch.split("\n").slice(0, 3).join(" | ").slice(0, 200);
                    batchResults.push({
                        index: i,
                        status: "error",
                        error: e.message ?? String(err),
                        lineNumber: typeof e.lineNumber === "number" ? e.lineNumber : undefined,
                        preview,
                    });
                }
            }

            const errCount = batchResults.filter(r => r.status === "error").length;
            const file_status: FileResult["file_status"] =
                errCount === 0 ? "ok" : errCount === batchResults.length ? "error" : "partial";
            results.push({ file, file_status, batches: batchResults });
        }

        return NextResponse.json({ results, total: files.length });
    } catch (err: unknown) {
        const e = err as { message?: string };
        return NextResponse.json({ error: "Migration failed", details: e.message ?? String(err) }, { status: 500 });
    }
}
