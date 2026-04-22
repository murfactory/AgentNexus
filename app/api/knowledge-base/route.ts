import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth"; // Verified correct import path
import { 
    SearchClient, 
    SearchIndexClient,
    AzureKeyCredential
} from "@azure/search-documents";
import AdmZip from "adm-zip";
import { indexFile, ensureIndexExists, indexContent } from "./service";
import { getUsage } from "@/shared/lib/cost/quota-manager";
import pLimit from "p-limit";
import busboy from "busboy";
import { Readable } from "stream";

export const runtime = "nodejs";

import { listCustomers } from "@/shared/lib/db/customers-client";
import { loadCustomerAccess, canAccessCustomer } from "@/shared/lib/auth/customer-access";

const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";
const VALID_EXTENSIONS = [".al", ".md", ".txt", ".json", ".xml", ".ts", ".js", ".html", ".css", ".yaml", ".yml", ".pdf", ".xlsx", ".xlsm", ".csv", ".docx", ".png", ".jpg", ".jpeg", ".tiff", ".tif", ".bmp"];

function escapeOData(value: string): string {
    return value.replace(/'/g, "''");
}

// --- DELETE / GET (Existing Logic) ---

export async function DELETE(req: NextRequest) {
    const denied = await requireTileAccess("knowledge");
    if (denied) return denied;

    try {
        const url = new URL(req.url);
        const filename = url.searchParams.get("filename");

        if (!filename) return NextResponse.json({ error: "Filename required" }, { status: 400 });

        const indexName = url.searchParams.get("indexName") || INDEX_NAME;

        if (!filename) return NextResponse.json({ error: "Filename required" }, { status: 400 });

        const escaped = escapeOData(filename);
        const searchClient = new SearchClient(SEARCH_ENDPOINT, indexName, new AzureKeyCredential(SEARCH_KEY));

        let odataFilter = `metadata_source eq '${escaped}'`;
        // If it looks like a ZIP archive (container), delete everything starting with it
        if (filename.toLowerCase().endsWith(".zip")) {
            odataFilter = `metadata_source eq '${escaped}' or search.ismatch('${escaped}/*', 'metadata_source')`;
            // Actually, simplest prefix match for OData in Azure Search:
            // "metadata_source eq 'foo.zip' or (metadata_source ge 'foo.zip/' and metadata_source lt 'foo.zip0')"
            // Better: use direct search with simple query if filter is hard, but deleteDocuments takes IDs.
            // Let's use wildcard search to find IDs first.
        }

        // Revised Approach: Use Search to find IDs
        let searchResults;
        const allIds: string[] = [];

        if (filename.toLowerCase().endsWith(".zip")) {
             // Prefix search for ZIP contents
             // Using Range Filter (ge/lt) which is universally supported for strings
             // Prefix: filename + "/"
             // Upper Bound: filename + "0" (since '/' is ascii 47, '0' is ascii 48)
             const prefix = escapeOData(filename + "/");
             const upperBound = escapeOData(filename + "0");

             let hasMore = true;
             while (hasMore) {
                 const results = await searchClient.search("*", {
                    filter: `metadata_source eq '${escaped}' or (metadata_source ge '${prefix}' and metadata_source lt '${upperBound}')`,
                    select: ["id"],
                    top: 1000
                });

                let count = 0;
                for await (const result of results.results) {
                    allIds.push((result.document as any).id);
                    count++;
                }

                if (count < 1000) hasMore = false;
                if (allIds.length > 50000) hasMore = false; // Increased safety limits
             }
        } else {
            // Exact match
            const results = await searchClient.search("*", {
                filter: `metadata_source eq '${escaped}'`,
                select: ["id"],
                top: 5000
            });
            for await (const result of results.results) {
                allIds.push((result.document as any).id);
            }
        }

        const documentsToDelete = allIds.map(id => ({ id }));

        if (documentsToDelete.length > 0) {
            // Delete in batches of 1000
            for (let i = 0; i < documentsToDelete.length; i += 1000) {
                 await searchClient.deleteDocuments(documentsToDelete.slice(i, i + 1000));
            }
        }

        return NextResponse.json({ message: `Deleted ${documentsToDelete.length} chunks.` });

    } catch (error: any) {
        console.error("Delete error details:", JSON.stringify(error, null, 2));
        console.error("Delete error stack:", error.stack);
        return NextResponse.json({ error: `Delete failed: ${error.message}` }, { status: 500 });
    }
}

export async function GET(req: NextRequest) {
    const denied = await requireTileAccess("knowledge");
    if (denied) return denied;

    try {
        const url = new URL(req.url);
        const mode = url.searchParams.get("mode") || "files";
        
        // MODE: INDICES (List all indices, labelled + access-filtered)
        if (mode === "indices") {
            const access = await loadCustomerAccess();
            if (!access.ok) return access.response;

            const allHubs = await listCustomers("all");
            const hubByIndex = new Map(
                allHubs.map((c) => [c.primary_index, c] as const),
            );

            type IndexGroup = "global" | "customer" | "shared";
            const indexClient = new SearchIndexClient(SEARCH_ENDPOINT, new AzureKeyCredential(SEARCH_KEY));
            const indices: Array<{
                name: string;
                documentCount: number;
                isDefault: boolean;
                group: IndexGroup;
                label: string;
                customerSlug?: string;
                color?: string | null;
            }> = [];

            for await (const index of indexClient.listIndexes()) {
                const hub = hubByIndex.get(index.name);

                // Hide customer indices the caller has no access to.
                // Shared hubs stay visible for every knowledge-tile user.
                if (hub && !hub.is_shared && !canAccessCustomer(access.ctx, hub.slug)) continue;

                let docCount = 0;
                try {
                    const stats = await indexClient.getIndexStatistics(index.name);
                    docCount = stats.documentCount;
                } catch (e) {
                    console.warn(`Failed to get stats for ${index.name}`, e);
                }

                if (hub) {
                    indices.push({
                        name: index.name,
                        documentCount: docCount,
                        isDefault: false,
                        group: hub.is_shared ? "shared" : "customer",
                        label: hub.name,
                        customerSlug: hub.slug,
                        color: hub.color,
                    });
                } else {
                    indices.push({
                        name: index.name,
                        documentCount: docCount,
                        isDefault: index.name === INDEX_NAME,
                        group: "global",
                        label: index.name === INDEX_NAME ? "BC Expert Index" : index.name,
                    });
                }
            }

            // Stable order: global → shared → customers, each alphabetized.
            const rank: Record<IndexGroup, number> = { global: 0, shared: 1, customer: 2 };
            indices.sort((a, b) => {
                if (a.group !== b.group) return rank[a.group] - rank[b.group];
                if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
                return a.label.localeCompare(b.label, "de");
            });

            return NextResponse.json({ indices });
        }

        // MODE: USAGE (Get Cost Stats)
        if (mode === "usage") {
            const usage = await getUsage();
            return NextResponse.json(usage);
        }

        // MODE: FILES (List files in specific index)
        const targetIndex = url.searchParams.get("indexName") || INDEX_NAME;
        const searchClient = new SearchClient(SEARCH_ENDPOINT, targetIndex, new AzureKeyCredential(SEARCH_KEY));
        
        const searchResults = await searchClient.search("*", {
            facets: ["metadata_source,count:5000"],
            top: 0 
        });

        const files = searchResults.facets?.metadata_source?.map(f => ({
            name: f.value,
            count: f.count
        })) || [];

        return NextResponse.json({ files });
    } catch (error: any) {
        if (error.statusCode === 404) return NextResponse.json({ files: [] });
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

// --- MAIN POST HANDLER ---

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("knowledge");
    if (denied) return denied;

    const encoder = new TextEncoder();

    // 1. Parse Body (FormData or JSON)
    let formData: any = {}; 
    let jsonBody: any = null;
    let isMultipart = false;

    // --- STREAM TO DISK APPROACH (For Large Files) ---
    const fs = require("fs"); 
    const os = require("os");
    const path = require("path");
    const tempDir = os.tmpdir();
    const tempFilePath = path.join(tempDir, `upload_${Date.now()}.tmp`);

    // Variables for downstream logic
    let file: File | { name: string, path: string } | null = null;
    let githubUrl: string | null = null;
    let useSemanticAnalysis = false;
    let targetIndex = INDEX_NAME;
    let action = "";

    try {
        const contentType = req.headers.get("content-type") || "";
        console.log(`[DEBUG] Content-Type: ${contentType}`);

        if (contentType.includes("application/json")) {
            jsonBody = await req.json();
            action = jsonBody.action;
            githubUrl = jsonBody.githubUrl;
            useSemanticAnalysis = jsonBody.useSemanticAnalysis;
            targetIndex = jsonBody.targetIndex || INDEX_NAME;

        } else if (contentType.includes("multipart/form-data")) {
            isMultipart = true;
            
            // Native Next.js FormData Parsing
            const formDataMap = await req.formData();
            
            const fileEntry = formDataMap.get("file");
            if (fileEntry && fileEntry instanceof File) {
                 console.log(`[DEBUG] Received File: ${fileEntry.name} (${fileEntry.size} bytes)`);
                 
                 // Stream/Write to Disk
                 const buffer = Buffer.from(await fileEntry.arrayBuffer());
                 fs.writeFileSync(tempFilePath, buffer);
                 console.log(`[DEBUG] Saved to disk: ${tempFilePath}`);

                 formData["filePath"] = tempFilePath;
                 formData["filename"] = fileEntry.name;
                 
                  file = {
                    name: fileEntry.name,
                    path: tempFilePath
                 };
            }

            githubUrl = formDataMap.get("githubUrl") as string;
            useSemanticAnalysis = formDataMap.get("useSemanticAnalysis") === "true";
            targetIndex = (formDataMap.get("targetIndex") as string) || INDEX_NAME;
            action = formDataMap.get("action") as string;
        }
    } catch (e: any) {
        console.error("Upload Parsing Error:", e);
         // Clean up temp file
        try { if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch {}
        return NextResponse.json({ error: `Upload Failed: ${e.message}` }, { status: 400 });
    }

    const stream = new ReadableStream({
        async start(controller) {
            const sendLog = (msg: string, status: "processing" | "success" | "error" = "processing") => {
                const data = JSON.stringify({ log: msg, status });
                try {
                    controller.enqueue(encoder.encode(`data: ${data}\n\n`));
                } catch (e) {
                    console.error("Controller enqueue failed", e);
                }
            };

            try {
                // 0. ENV CHECK
                const missingVars = [];
                if (!process.env.AZURE_SEARCH_ENDPOINT) missingVars.push("AZURE_SEARCH_ENDPOINT");
                if (!process.env.AZURE_SEARCH_KEY) missingVars.push("AZURE_SEARCH_KEY");
                if (!process.env.AZURE_OPENAI_ENDPOINT) missingVars.push("AZURE_OPENAI_ENDPOINT");
                if (!process.env.AZURE_OPENAI_API_KEY) missingVars.push("AZURE_OPENAI_API_KEY");

                if (missingVars.length > 0) {
                    throw new Error(`Missing Environment Configuration: ${missingVars.join(", ")}`);
                }

                sendLog(`Environment Check Passed.`);
                sendLog("Initializing Enterprise Ingestion Engine...");
                
                // Safe PDF require
                let pdfParse;
                try {
                    pdfParse = require("pdf-parse");
                } catch (e) {
                    console.warn("PDF Parse library not found/loaded", e);
                }

                // --- 1. EXTRACT DATA ---
                let file: File | { name: string, path: string } | null = null;
                let githubUrl: string | null = null;
                let useSemanticAnalysis = false;
                let targetIndex = INDEX_NAME;
                let action = "";

                if (isMultipart) {
                    // Start: Modified to use filePath
                    if (formData["filePath"]) {
                        file = {
                            name: formData["filename"],
                            path: formData["filePath"] 
                        } as any;
                    } else {
                        file = formData["file"] as File;
                    }
                    // End: Modified
                    
                    githubUrl = formData["githubUrl"] as string;
                    useSemanticAnalysis = formData["useSemanticAnalysis"] === "true";
                    targetIndex = formData["targetIndex"] as string || INDEX_NAME;
                    action = formData["action"] as string;
                } else if (jsonBody) {
                    githubUrl = jsonBody.githubUrl;
                    useSemanticAnalysis = jsonBody.useSemanticAnalysis;
                    targetIndex = jsonBody.targetIndex || INDEX_NAME;
                    action = jsonBody.action;
                }

                // --- 1.1 ACTION: EXPLICIT CREATE ---
                if (action === "create_index") {
                     sendLog(`Initializing Index '${targetIndex}'...`);
                     sendLog(`Applying Schema: AL-Architect V2 (Vectors + Metadata)...`);
                     await ensureIndexExists(sendLog, targetIndex);
                     sendLog(`Index '${targetIndex}' is ready.`, "success");
                     controller.close();
                     return;
                }

                if (!file && !githubUrl) {
                    throw new Error("No File or GitHub URL provided.");
                }

                // --- 2. PROCESSING ---
                if (file) {
                    sendLog(`Starting Ingestion of ${file.name} to index: ${targetIndex}...`);
                    await indexFile(file, useSemanticAnalysis, sendLog, targetIndex);
                    
                    // Cleanup Temp File
                    if ((file as any).path) {
                        try { require("fs").unlinkSync((file as any).path); } catch (e) { console.warn("Temp cleanup failed", e); }
                    }
                    
                    sendLog("Ingestion Complete.", "success");
                } 
                else if (githubUrl) {
                    sendLog(`Fetching GitHub Repo: ${githubUrl}...`);
                    // Clean URL
                    const cleanUrl = githubUrl.replace(/\/$/, "");
                    const parts = cleanUrl.split("/");
                    if (parts.length < 5) throw new Error("Invalid GitHub URL");
                    const owner = parts[3];
                    const repo = parts[4];
                    const branch = cleanUrl.includes("/tree/") ? cleanUrl.split("/tree/")[1] : "main";
                    
                    let apiBase = "https://api.github.com";
                    let webBaseUrl = `https://github.com/${owner}/${repo}/blob/${branch}`;

                    // Enterprise Logic (Basic)
                    if (process.env.AUTH_GITHUB_ENTERPRISE_URL && !cleanUrl.includes("github.com")) {
                        apiBase = `${process.env.AUTH_GITHUB_ENTERPRISE_URL}/api/v3`;
                        webBaseUrl = cleanUrl; // Simplified
                    }

                    const zipUrl = `${apiBase}/repos/${owner}/${repo}/zipball/${branch}`;
                    
                    // Auth Headers
                    const headers: any = { "User-Agent": "AL-Architect-Bot" };

                    // 1. Try Session Token (User Context)
                    try {
                        const session = await auth();
                        if (session?.accessToken) {
                            headers["Authorization"] = `Bearer ${session.accessToken}`;
                        }
                    } catch (e) { console.warn("Session Auth check failed", e); } 
                    
                    // 2. Fallback to Server Environment Token
                    if (!headers["Authorization"] && process.env.GITHUB_TOKEN) {
                         headers["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
                    }
                    // 3. GHE Fallback check
                    else if (zipUrl.includes(".ghe.com") || (process.env.AUTH_GITHUB_ENTERPRISE_URL && zipUrl.startsWith(process.env.AUTH_GITHUB_ENTERPRISE_URL))) {
                         throw new Error("GitHub Enterprise (GHE) requires 'GITHUB_TOKEN' in .env or a valid User Session.");
                    }

                    sendLog(`Downloading ZIP from ${zipUrl}...`);
                    const resp = await fetch(zipUrl, { headers });
                    if (!resp.ok) throw new Error(`GitHub Download Failed: ${resp.statusText}`);

                    const arrayBuffer = await resp.arrayBuffer();
                    const zip = new AdmZip(Buffer.from(arrayBuffer));
                    const zipEntries = zip.getEntries();

                    sendLog(`Extracted ${zipEntries.length} items. Indexing to ${targetIndex}...`);
                    
                    // Initialize Client for this batch
                    const searchClient = new SearchClient(SEARCH_ENDPOINT, targetIndex, new AzureKeyCredential(SEARCH_KEY));
                    
                    // Ensure Index Exists (if not created by direct file upload yet)
                    await ensureIndexExists(sendLog, targetIndex);

                    let count = 0;
                    const limit = pLimit(5); // Concurrency Limit: 5 files at a time
            
                    const tasks = zipEntries.map(entry => {
                        if (entry.isDirectory) return null;
                        const ext = "." + entry.name.split('.').pop()?.toLowerCase();
                        if (!VALID_EXTENSIONS.includes(ext)) return null;

                        return limit(async () => {
                            const relativePath = entry.entryName.substring(entry.entryName.indexOf("/") + 1);
                            const content = entry.getData().toString("utf-8");

                            await indexContent({
                                name: relativePath,
                                content: content,
                                type: ext.substring(1),
                                repoUrl: `${webBaseUrl}/${relativePath}#L`
                            }, useSemanticAnalysis, sendLog, searchClient);
                            count++;
                        });
                    }).filter(t => t !== null);

                    await Promise.all(tasks);
                    sendLog(`Successfully indexed ${count} files from GitHub.`, "success");
                }

                controller.close();

            } catch (e: any) {
                sendLog(`Fatal Error: ${e.message}`, "error");
                controller.close();
            }
        }
    });

    return new NextResponse(stream, {
        headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "Connection": "keep-alive"
        }
    });
}
