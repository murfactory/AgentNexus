// Runs ALL Azure SQL migrations from shared/lib/db/migrations/ in numeric order.
// Tracks applied migrations in a `_schema_migrations` table so re-runs are idempotent.
// Handles GO-separated T-SQL batches.
//
// Usage:
//   npx tsx scripts/run-all-migrations.ts [env] [--dry-run] [--force]
//     env        local | staging | prod  (default: local)
//     --dry-run  list pending migrations without applying
//     --force    re-apply every migration (for nuke-and-pave on a fresh DB)
//
// Env vars (from .env.local):
//   AZURE_SQL_SERVER, AZURE_SQL_USER, AZURE_SQL_PASSWORD,
//   AZURE_SQL_DATABASE (local), AZURE_SQL_DATABASE_staging, AZURE_SQL_DATABASE_prod

import { readFileSync, readdirSync } from "fs";
import { resolve, join } from "path";
import sql from "mssql";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });

// Resolved relative to process.cwd() so npm scripts run it from the package root.
const MIGRATIONS_DIR = resolve(process.cwd(), "shared/lib/db/migrations");
const TRACKING_TABLE = "_schema_migrations";

function pickDatabase(target: string): string {
    if (target === "staging") {
        const staging = process.env.AZURE_SQL_DATABASE_staging;
        if (!staging) throw new Error("AZURE_SQL_DATABASE_staging not set in .env.local");
        return staging;
    }
    if (target === "prod") {
        const prod = process.env.AZURE_SQL_DATABASE_prod ?? process.env.AZURE_SQL_DATABASE;
        if (!prod) throw new Error("Neither AZURE_SQL_DATABASE_prod nor AZURE_SQL_DATABASE set");
        return prod;
    }
    const local = process.env.AZURE_SQL_DATABASE;
    if (!local) throw new Error("AZURE_SQL_DATABASE not set in .env.local");
    return local;
}

function splitBatches(script: string): string[] {
    return script
        .split(/^\s*GO\s*$/gim)
        .map((b) => b.trim())
        .filter((b) => b.length > 0);
}

async function ensureTrackingTable(pool: sql.ConnectionPool): Promise<void> {
    await pool.request().query(`
        IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = '${TRACKING_TABLE}')
        BEGIN
            CREATE TABLE ${TRACKING_TABLE} (
                name NVARCHAR(255) NOT NULL PRIMARY KEY,
                applied_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
            );
        END
    `);
}

async function getAppliedMigrations(pool: sql.ConnectionPool): Promise<Set<string>> {
    const r = await pool.request().query(`SELECT name FROM ${TRACKING_TABLE}`);
    return new Set(r.recordset.map((row: { name: string }) => row.name));
}

async function recordApplied(pool: sql.ConnectionPool, name: string): Promise<void> {
    await pool.request()
        .input("name", sql.NVarChar, name)
        .query(`
            IF NOT EXISTS (SELECT 1 FROM ${TRACKING_TABLE} WHERE name = @name)
                INSERT INTO ${TRACKING_TABLE} (name) VALUES (@name);
        `);
}

async function confirmTarget(target: string, database: string, pending: number): Promise<boolean> {
    if (target === "local") return true;
    // Prod + staging get an interactive confirmation to prevent accidents.
    const readline = await import("readline/promises");
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(
        `\n⚠  About to apply ${pending} migration(s) to ${target.toUpperCase()} (${database}).\n   Type "yes" to continue: `
    );
    rl.close();
    return answer.trim().toLowerCase() === "yes";
}

async function main() {
    const args = process.argv.slice(2);
    const target = args.find((a) => !a.startsWith("--")) ?? "local";
    const dryRun = args.includes("--dry-run");
    const force = args.includes("--force");

    if (!["local", "staging", "prod"].includes(target)) {
        console.error(`Unknown target "${target}". Use local | staging | prod.`);
        process.exit(1);
    }

    const server = process.env.AZURE_SQL_SERVER;
    const user = process.env.AZURE_SQL_USER;
    const password = process.env.AZURE_SQL_PASSWORD;
    if (!server || !user || !password) {
        console.error("AZURE_SQL_SERVER / AZURE_SQL_USER / AZURE_SQL_PASSWORD must be set in .env.local");
        process.exit(1);
    }

    const database = pickDatabase(target);

    const allFiles = readdirSync(MIGRATIONS_DIR).sort();
    const sqlFiles = allFiles.filter((f) => f.endsWith(".sql"));
    const nonSqlFiles = allFiles.filter((f) => !f.endsWith(".sql"));

    console.log(`▸ target     : ${target} (${database})`);
    console.log(`▸ server     : ${server}`);
    console.log(`▸ migrations : ${sqlFiles.length} .sql files`);
    if (nonSqlFiles.length > 0) {
        console.log(`▸ ignored    : ${nonSqlFiles.join(", ")} (non-SQL — handle manually if needed)`);
    }
    if (dryRun) console.log("▸ mode       : DRY RUN (no changes)");
    if (force) console.log("▸ mode       : FORCE (ignore tracking table, re-apply all)");
    console.log("");

    const pool = new sql.ConnectionPool({
        server,
        database,
        user,
        password,
        options: { encrypt: true, trustServerCertificate: false },
        connectionTimeout: 60000,
        requestTimeout: 120000,
    });

    await pool.connect();
    console.log("✓ connected\n");

    await ensureTrackingTable(pool);
    const applied = force ? new Set<string>() : await getAppliedMigrations(pool);
    const pending = sqlFiles.filter((f) => !applied.has(f));
    const skipCount = sqlFiles.length - pending.length;

    if (skipCount > 0 && !force) {
        console.log(`  ${skipCount} already applied (tracked in ${TRACKING_TABLE})`);
    }
    console.log(`  ${pending.length} to apply\n`);

    if (pending.length === 0) {
        console.log("✓ nothing to do");
        await pool.close();
        return;
    }

    if (dryRun) {
        console.log("Pending migrations:");
        pending.forEach((p) => console.log(`  - ${p}`));
        await pool.close();
        return;
    }

    if (!(await confirmTarget(target, database, pending.length))) {
        console.log("✗ aborted by user");
        await pool.close();
        process.exit(1);
    }

    let successCount = 0;
    for (const file of pending) {
        const filePath = join(MIGRATIONS_DIR, file);
        const script = readFileSync(filePath, "utf-8");
        const batches = splitBatches(script);
        const start = Date.now();

        process.stdout.write(`► ${file} (${batches.length} batch${batches.length === 1 ? "" : "es"}) ... `);

        try {
            for (const batch of batches) {
                await pool.request().query(batch);
            }
            await recordApplied(pool, file);
            const ms = Date.now() - start;
            console.log(`✓ ${ms}ms`);
            successCount++;
        } catch (err) {
            const ms = Date.now() - start;
            console.log(`✗ FAILED after ${ms}ms`);
            console.error(`  ${err instanceof Error ? err.message : err}`);
            await pool.close();
            console.error(
                `\n✗ stopped at ${file}. Applied so far: ${successCount}/${pending.length}. ` +
                `Fix the issue and re-run — already-applied migrations will be skipped.`
            );
            process.exit(2);
        }
    }

    await pool.close();
    console.log(`\n✓ all migrations complete. ${successCount} applied.`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
