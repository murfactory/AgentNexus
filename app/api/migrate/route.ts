import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";
import fs from "fs";
import path from "path";

export const runtime = "nodejs";

/**
 * POST /api/migrate
 * Runs all SQL migrations in order against the current database.
 * Protected by a secret key to prevent unauthorized access.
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

        let files: string[];
        try {
            files = fs.readdirSync(migrationsDir)
                .filter(f => f.endsWith(".sql"))
                .sort();
        } catch {
            return NextResponse.json({ error: "Migrations directory not found", path: migrationsDir }, { status: 500 });
        }

        const results: { file: string; status: string; error?: string }[] = [];

        for (const file of files) {
            const filePath = path.join(migrationsDir, file);
            const sqlContent = fs.readFileSync(filePath, "utf-8");

            // Split on GO statements (MSSQL batch separator)
            const batches = sqlContent
                .split(/^\s*GO\s*$/gim)
                .map(b => b.trim())
                .filter(b => b.length > 0);

            try {
                for (const batch of batches) {
                    await pool.request().query(batch);
                }
                results.push({ file, status: "ok" });
            } catch (err: any) {
                results.push({ file, status: "error", error: err.message });
            }
        }

        return NextResponse.json({ results, total: files.length });
    } catch (err: any) {
        return NextResponse.json({ error: "Migration failed", details: err.message }, { status: 500 });
    }
}
