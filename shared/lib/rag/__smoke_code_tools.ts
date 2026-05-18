/**
 * Smoke harness for the MCP code-retrieval handlers.
 *
 * Usage:
 *   npx tsx shared/lib/rag/__smoke_code_tools.ts <customer-slug> [symbol-name]
 *
 * Pre-reqs:
 *   - AZURE_SEARCH_ENDPOINT + AZURE_SEARCH_KEY set
 *   - The customer slug exists in the DB and has a populated symbols-<slug>
 *     index (i.e. at least one AL file has been ingested against it)
 *
 * The harness fabricates an admin McpContext — it does NOT go through the
 * auth pipeline. Do not expose it via an HTTP route.
 */

import { findSymbolHandler } from "@/shared/lib/mcp/handlers/find-symbol";
import { listFilesHandler } from "@/shared/lib/mcp/handlers/list-files";
import { readFileHandler } from "@/shared/lib/mcp/handlers/read-file";
import { searchCodeHandler } from "@/shared/lib/mcp/handlers/search-code";
import { findReferencesHandler } from "@/shared/lib/mcp/handlers/find-references";
import type { McpContext } from "@/shared/lib/mcp/auth/context";

const slug = process.argv[2];
const symbolName = process.argv[3] ?? "Customer";

if (!slug) {
    console.error("Usage: tsx __smoke_code_tools.ts <slug> [symbol-name]");
    process.exit(1);
}

// Admin context — bypasses slug ACL (allowedCustomerSlugs="*"). This is only
// acceptable because the harness runs locally and never speaks over HTTP.
const ctx: McpContext = {
    userId: -1,
    userEmail: "smoke-harness@local",
    role: "admin",
    allowedCustomerSlugs: "*",
    hasKnowledgeTile: true,
    transport: "rest",
    adoToken: "",
    mcpEnabled: true,
    tileAccess: {
        knowledge: true,
        workspace: true,
        devops: true,
        "resource-planner": true,
        projektplaner: true,
        "diagram-generator": true,
    },
};

async function section<T>(name: string, fn: () => Promise<T>): Promise<void> {
    console.log(`\n=== ${name} ===`);
    const t0 = Date.now();
    try {
        const result = await fn();
        console.log(`  (${Date.now() - t0}ms)`);
        console.log(JSON.stringify(result, null, 2).split("\n").slice(0, 30).join("\n"));
    } catch (e: any) {
        console.error(`  ERROR: ${e?.message ?? e}`);
    }
}

(async () => {
    await section("list_files (first 10)", () =>
        listFilesHandler(ctx, { slug, topK: 10 })
    );

    await section(`find_symbol name="${symbolName}"`, () =>
        findSymbolHandler(ctx, { slug, name: symbolName })
    );

    await section(`find_symbol name="${symbolName}" type="table"`, () =>
        findSymbolHandler(ctx, { slug, name: symbolName, type: "table" })
    );

    await section(`search_code query="${symbolName}" top 5`, () =>
        searchCodeHandler(ctx, { slug, query: symbolName, topK: 5 })
    );

    await section(`find_references name="${symbolName}" top 5`, () =>
        findReferencesHandler(ctx, { slug, name: symbolName, topK: 5 })
    );

    // read_file picks whatever list_files returned first.
    const files = await listFilesHandler(ctx, { slug, topK: 1 });
    if (files.files.length > 0) {
        const path = files.files[0].file_path;
        await section(`read_file path="${path}" lines 1-30`, () =>
            readFileHandler(ctx, { slug, path, lineStart: 1, lineEnd: 30 })
        );
    } else {
        console.log("\n(skip read_file — no files in index)");
    }
})();
