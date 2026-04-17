// Runs an Azure SQL migration file against the configured DB.
// Handles GO-separated T-SQL batches.
// Usage:
//   npx tsx scripts/run-migration.ts <migration-file> [env=local|staging|prod]
//     local   -> AZURE_SQL_DATABASE        (default)
//     staging -> AZURE_SQL_DATABASE_staging
//     prod    -> AZURE_SQL_DATABASE_prod (falls zurück auf AZURE_SQL_DATABASE)

import { readFileSync } from "fs";
import { resolve } from "path";
import sql from "mssql";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });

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

/** Splits a T-SQL script on GO statement (case-insensitive, on its own line). */
function splitBatches(script: string): string[] {
    return script
        .split(/^\s*GO\s*$/gim)
        .map((b) => b.trim())
        .filter((b) => b.length > 0);
}

async function main() {
    const migrationPath = process.argv[2];
    const target = process.argv[3] ?? "local";

    if (!migrationPath) {
        console.error("Usage: npx tsx scripts/run-migration.ts <migration-file> [local|staging|prod]");
        process.exit(1);
    }

    const server = process.env.AZURE_SQL_SERVER;
    const user = process.env.AZURE_SQL_USER;
    const password = process.env.AZURE_SQL_PASSWORD;
    if (!server || !user || !password) {
        console.error("AZURE_SQL_SERVER / USER / PASSWORD must be set in .env.local");
        process.exit(1);
    }

    const database = pickDatabase(target);
    const absPath = resolve(migrationPath);
    const script = readFileSync(absPath, "utf-8");
    const batches = splitBatches(script);

    console.log(`▸ target : ${target} (${database})`);
    console.log(`▸ server : ${server}`);
    console.log(`▸ file   : ${absPath}`);
    console.log(`▸ batches: ${batches.length}`);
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
    console.log("✓ connected");

    let i = 0;
    for (const batch of batches) {
        i += 1;
        const preview = batch.slice(0, 80).replace(/\s+/g, " ");
        try {
            await pool.request().query(batch);
            console.log(`  [${i}/${batches.length}] ok — ${preview}${batch.length > 80 ? "..." : ""}`);
        } catch (err) {
            console.error(`  [${i}/${batches.length}] FAILED — ${preview}${batch.length > 80 ? "..." : ""}`);
            console.error(err instanceof Error ? err.message : err);
            await pool.close();
            process.exit(2);
        }
    }

    await pool.close();
    console.log("\n✓ migration complete");
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
