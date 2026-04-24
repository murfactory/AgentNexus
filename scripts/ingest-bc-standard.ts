/**
 * Phase 4a: Ingest BC Standard apps (Base Application + BCApps layers) as
 * deterministic symbols into a shared `bc-standard-symbols-<version>` Azure
 * Search index. Pure-symbols; no OpenAI embeddings involved. Independent of
 * per-customer chunk indices.
 *
 * Usage:
 *   npx tsx scripts/ingest-bc-standard.ts \
 *     --version 26.0 \
 *     --base-app "C:/Users/40559/Documents/Microsoft_Base Application_26.0.30643.34048/src" \
 *     --bc-apps  "C:/Dev/Customer/BCApps/src" \
 *     [--rebuild]
 *
 *   --version      Mandatory. Tagged on every symbol (`bcVersion`,
 *                  `availableFrom`) and used to name the target index
 *                  (`bc-standard-symbols-<version>`).
 *   --base-app     Optional. Path to the Base Application's `src/`.
 *   --bc-apps      Optional. Path to BCApps' `src/` (includes System Application,
 *                  Business Foundation, and the W1 Apps extensions).
 *   --rebuild      Drop the index before ingesting. Without this flag, rows
 *                  are upserted (deterministic IDs) but files removed from the
 *                  source would leave orphan symbols in the index.
 *
 * Env vars (loaded from .env.local):
 *   AZURE_SEARCH_ENDPOINT, AZURE_SEARCH_KEY
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { config as loadEnv } from "dotenv";
import { SearchClient, SearchIndexClient, AzureKeyCredential } from "@azure/search-documents";

loadEnv({ path: ".env.local" });

import { extractSymbols } from "../features/knowledge/lib/ingestion/al-symbols";
import { symbolToSearchDoc, SYMBOL_INDEX_FIELDS } from "../shared/lib/rag/symbol-index-schema";

const UPLOAD_BATCH = 500; // Azure Search accepts up to 1000 per call; 500 is safe headroom.

/* -------------------------------------------------------------------------- */
/* CLI args                                                                    */
/* -------------------------------------------------------------------------- */

interface CliArgs {
    version: string;
    baseApp?: string;
    bcApps?: string;
    appsRoot?: string;
    rebuild: boolean;
}

function parseArgs(): CliArgs {
    const a: Record<string, string | boolean> = {};
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i++) {
        const tok = argv[i];
        if (!tok.startsWith("--")) continue;
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) {
            a[key] = true;
        } else {
            a[key] = next;
            i++;
        }
    }

    if (!a.version || typeof a.version !== "string") {
        console.error("ERROR: --version is required (e.g. --version 26.0)\n");
        console.error("Usage: tsx scripts/ingest-bc-standard.ts --version <v> [--base-app <path>] [--bc-apps <path>] [--apps-root <path>] [--rebuild]");
        process.exit(1);
    }
    if (!a["base-app"] && !a["bc-apps"] && !a["apps-root"]) {
        console.error("ERROR: at least one of --base-app, --bc-apps, or --apps-root must be provided.");
        process.exit(1);
    }

    return {
        version: a.version as string,
        baseApp: typeof a["base-app"] === "string" ? (a["base-app"] as string) : undefined,
        bcApps: typeof a["bc-apps"] === "string" ? (a["bc-apps"] as string) : undefined,
        appsRoot: typeof a["apps-root"] === "string" ? (a["apps-root"] as string) : undefined,
        rebuild: a.rebuild === true,
    };
}

/* -------------------------------------------------------------------------- */
/* Filesystem walk                                                             */
/* -------------------------------------------------------------------------- */

function walkAL(dir: string, out: string[] = []): string[] {
    let entries: string[];
    try {
        entries = readdirSync(dir);
    } catch {
        return out;
    }
    for (const entry of entries) {
        const full = join(dir, entry);
        try {
            const s = statSync(full);
            if (s.isDirectory()) walkAL(full, out);
            else if (entry.endsWith(".al")) out.push(full);
        } catch {
            // unreadable entry — skip
        }
    }
    return out;
}

/* -------------------------------------------------------------------------- */
/* Azure Search helpers                                                        */
/* -------------------------------------------------------------------------- */

function getClients(indexName: string) {
    const endpoint = process.env.AZURE_SEARCH_ENDPOINT;
    const key = process.env.AZURE_SEARCH_KEY;
    if (!endpoint || !key) {
        console.error("ERROR: AZURE_SEARCH_ENDPOINT / AZURE_SEARCH_KEY not set (check .env.local).");
        process.exit(1);
    }
    const creds = new AzureKeyCredential(key);
    return {
        indexClient: new SearchIndexClient(endpoint, creds),
        searchClient: new SearchClient<any>(endpoint, indexName, creds),
    };
}

async function ensureIndex(indexClient: SearchIndexClient, indexName: string, rebuild: boolean) {
    if (rebuild) {
        try {
            await indexClient.deleteIndex(indexName);
            console.log(`[index] dropped ${indexName}`);
        } catch (e: any) {
            const status = e?.statusCode ?? e?.code;
            if (status !== 404) throw e;
        }
    }
    try {
        await indexClient.getIndex(indexName);
        console.log(`[index] ${indexName} already exists`);
    } catch (e: any) {
        if (e?.statusCode !== 404) throw e;
        await indexClient.createIndex({ name: indexName, fields: SYMBOL_INDEX_FIELDS });
        console.log(`[index] created ${indexName}`);
    }
}

/* -------------------------------------------------------------------------- */
/* Main                                                                        */
/* -------------------------------------------------------------------------- */

async function main() {
    const args = parseArgs();
    // Azure Search index names are restricted to lowercase letters, digits and
    // dashes. Version strings like "26.0" contain a dot, so sanitize it here.
    // The raw version is still used verbatim for the `bcVersion` /
    // `availableFrom` tags on each symbol doc.
    const indexSuffix = args.version.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const indexName = `bc-standard-symbols-${indexSuffix}`;

    const { indexClient, searchClient } = getClients(indexName);
    await ensureIndex(indexClient, indexName, args.rebuild);

    interface Root { label: string; path: string; }
    const roots: Root[] = [];
    if (args.baseApp) roots.push({ label: "BaseApp", path: args.baseApp });
    if (args.bcApps) roots.push({ label: "BCApps", path: args.bcApps });
    if (args.appsRoot) {
        const subdirs = readdirSync(args.appsRoot).filter((n) => {
            try { return statSync(join(args.appsRoot!, n)).isDirectory(); } catch { return false; }
        });
        for (const sub of subdirs) {
            roots.push({ label: sub, path: join(args.appsRoot, sub) });
        }
    }

    const t0 = Date.now();
    let totalFiles = 0;
    let totalSymbols = 0;
    let totalErrors = 0;
    let totalUploaded = 0;
    let batch: any[] = [];

    const flush = async () => {
        if (batch.length === 0) return;
        await searchClient.uploadDocuments(batch);
        totalUploaded += batch.length;
        batch = [];
    };

    for (const root of roots) {
        const files = walkAL(root.path);
        console.log(`[${root.label}] walking ${files.length} .al files from ${root.path}`);

        for (const absolute of files) {
            const rel = relative(root.path, absolute).split(sep).join("/");
            // Layer-prefix so BaseApp/Sales/... and BCApps/System Application/...
            // are distinguishable (and don't collide with customer paths in the
            // rare case a customer has a same-relative-path file).
            const prefixedPath = `${root.label}/${rel}`;

            try {
                const content = readFileSync(absolute, "utf-8");
                const symbols = extractSymbols(content, prefixedPath, {
                    bcVersion: args.version,
                    availableFrom: args.version,
                });
                for (const s of symbols) {
                    batch.push(symbolToSearchDoc(s));
                    if (batch.length >= UPLOAD_BATCH) await flush();
                }
                totalSymbols += symbols.length;
                totalFiles++;
            } catch (e: any) {
                totalErrors++;
                console.error(`  ! ${prefixedPath}: ${e.message}`);
            }

            if (totalFiles % 500 === 0 && totalFiles > 0) {
                const sec = Math.round((Date.now() - t0) / 1000);
                console.log(`  … ${totalFiles} files, ${totalSymbols} symbols, ${totalUploaded} uploaded, ${sec}s`);
            }
        }
    }

    await flush();
    const elapsed = Math.round((Date.now() - t0) / 1000);
    console.log(`\n[done] ${totalFiles} files, ${totalSymbols} symbols extracted`);
    console.log(`       ${totalUploaded} symbols uploaded to ${indexName}`);
    console.log(`       ${totalErrors} errors, ${elapsed}s wall time`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
