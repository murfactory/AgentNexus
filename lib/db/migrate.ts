import sql from 'mssql';
import fs from 'fs';
import path from 'path';
import { getPool } from './sql-client';

/**
 * Auto-Migration Runner
 * - Reads all .sql files from lib/db/migrations/ in alphanumeric order
 * - Tracks executed migrations in a _Migrations table
 * - Safe to run repeatedly (idempotent)
 */

async function ensureMigrationsTable(pool: sql.ConnectionPool) {
    await pool.request().query(`
        IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('_Migrations') AND type = 'U')
        BEGIN
            CREATE TABLE _Migrations (
                id INT IDENTITY(1,1) PRIMARY KEY,
                name NVARCHAR(255) NOT NULL UNIQUE,
                executed_at DATETIME2 DEFAULT GETUTCDATE()
            );
        END
    `);
}

async function getExecutedMigrations(pool: sql.ConnectionPool): Promise<Set<string>> {
    const result = await pool.request().query('SELECT name FROM _Migrations');
    return new Set(result.recordset.map((r: { name: string }) => r.name));
}

async function markMigrationExecuted(pool: sql.ConnectionPool, name: string) {
    await pool.request()
        .input('name', sql.NVarChar, name)
        .query('INSERT INTO _Migrations (name) VALUES (@name)');
}

export async function runMigrations(): Promise<{ ran: string[]; skipped: string[] }> {
    const pool = await getPool();
    await ensureMigrationsTable(pool);

    const executed = await getExecutedMigrations(pool);
    const migrationsDir = path.join(process.cwd(), 'lib', 'db', 'migrations');

    if (!fs.existsSync(migrationsDir)) {
        console.log('[migrate] No migrations directory found');
        return { ran: [], skipped: [] };
    }

    const files = fs.readdirSync(migrationsDir)
        .filter(f => f.endsWith('.sql'))
        .sort(); // Alphanumeric order: 001_, 002_, 003_, ...

    const ran: string[] = [];
    const skipped: string[] = [];

    for (const file of files) {
        if (executed.has(file)) {
            skipped.push(file);
            continue;
        }

        console.log(`[migrate] Running: ${file}`);
        const sqlContent = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');

        // Split on GO statements for batch execution
        const batches = sqlContent
            .split(/^\s*GO\s*$/gmi)
            .map(b => b.trim())
            .filter(b => b.length > 0);

        for (const batch of batches) {
            try {
                await pool.request().query(batch);
            } catch (err: any) {
                console.error(`[migrate] Error in ${file}:`, err.message);
                throw new Error(`Migration ${file} failed: ${err.message}`);
            }
        }

        await markMigrationExecuted(pool, file);
        ran.push(file);
        console.log(`[migrate] ✓ ${file}`);
    }

    if (ran.length === 0) {
        console.log('[migrate] All migrations up to date');
    } else {
        console.log(`[migrate] Ran ${ran.length} migration(s)`);
    }

    return { ran, skipped };
}

// CLI entry point: npx ts-node lib/db/migrate.ts
if (require.main === module) {
    runMigrations()
        .then(({ ran, skipped }) => {
            console.log(`\nDone. Ran: ${ran.length}, Skipped: ${skipped.length}`);
            process.exit(0);
        })
        .catch(err => {
            console.error('Migration failed:', err);
            process.exit(1);
        });
}
