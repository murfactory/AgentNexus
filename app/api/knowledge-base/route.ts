import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { 
    SearchClient, 
    AzureKeyCredential
} from "@azure/search-documents";
import AdmZip from "adm-zip";
import { indexFile, ensureIndexExists } from "./service";

export const runtime = "nodejs";

const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";
const VALID_EXTENSIONS = [".al", ".md", ".txt", ".json", ".xml", ".ts", ".js", ".html", ".css", ".yaml", ".yml"];

// --- DELETE / GET (Existing Logic) ---

export async function DELETE(req: NextRequest) {
    try {
        const url = new URL(req.url);
        const filename = url.searchParams.get("filename");
        
        if (!filename) return NextResponse.json({ error: "Filename required" }, { status: 400 });

        const searchClient = new SearchClient(SEARCH_ENDPOINT, INDEX_NAME, new AzureKeyCredential(SEARCH_KEY));
        const odataFilter = `metadata_source eq '${filename}'`; 

        const searchResults = await searchClient.search("*", {
            filter: odataFilter,
            select: ["id"],
            top: 1000 
        });

        const documentsToDelete = [];
        for await (const result of searchResults.results) {
            documentsToDelete.push({ id: (result.document as any).id });
        }

        if (documentsToDelete.length > 0) {
            await searchClient.deleteDocuments(documentsToDelete);
        }

        return NextResponse.json({ message: `Deleted ${documentsToDelete.length} chunks.` });

    } catch (error: any) {
        console.error("Delete error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function GET(req: NextRequest) {
    try {
        const searchClient = new SearchClient(SEARCH_ENDPOINT, INDEX_NAME, new AzureKeyCredential(SEARCH_KEY));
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
    const encoder = new TextEncoder();
    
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
                if (!process.env.AZURE_OPENAI_KEY) missingVars.push("AZURE_OPENAI_KEY");

                if (missingVars.length > 0) {
                    throw new Error(`Missing Environment Configuration: ${missingVars.join(", ")}`);
                }

                sendLog(`Environment Check Passed. OPENAI_BASE_URL is ${process.env.OPENAI_BASE_URL ? 'SET (Might cause conflict)' : 'NOT SET'}.`);
                sendLog("Initializing processing...");
                
                // Safe PDF require
                let pdfParse;
                try {
                    pdfParse = require("pdf-parse");
                } catch (e) {
                    console.warn("PDF Parse library not found/loaded", e);
                }

                await ensureIndexExists(sendLog);

                const formData = await req.formData();
                const file = formData.get("file") as File | null;
                const githubUrl = formData.get("githubUrl") as string | null;
                const useSemanticAnalysis = formData.get("useSemanticAnalysis") === "true";
                
                // Get Session for Auth
                const session = await auth();

                let filesToProcess: { name: string, content: Buffer | string, type: string }[] = [];

                // 1. INPUT HANDLING
                if (githubUrl) {
                    sendLog(`Fetching GitHub Repo: ${githubUrl}...`);
                    const cleanUrl = githubUrl.replace(/\/$/, "");
                    const parts = cleanUrl.split("/");
                    const owner = parts[3];
                    const repo = parts[4];
                    const branch = cleanUrl.includes("/tree/") ? cleanUrl.split("/tree/")[1] : "main";
                    
                    // Determine API Base URL
                    let apiBase = "https://api.github.com";
                    
                    // Priority 1: Check Explicit Enterprise Config from Settings/Env
                    if (process.env.AUTH_GITHUB_ENTERPRISE_URL) {
                        // If the input URL matches the configured enterprise domain
                        // OR if we just want to force it (heuristic: input URL maps to enterprise)
                        if (cleanUrl.includes(process.env.AUTH_GITHUB_ENTERPRISE_URL) || !cleanUrl.includes("github.com")) {
                             const entUrl = new URL(process.env.AUTH_GITHUB_ENTERPRISE_URL);
                             apiBase = `${entUrl.protocol}//${entUrl.hostname}/api/v3`;
                             sendLog(`Using Enterprise Server (Configured): ${apiBase}`);
                        }
                    } else if (!cleanUrl.includes("github.com")) {
                        // Fallback: Heuristic extraction
                        const urlObj = new URL(cleanUrl);
                        apiBase = `${urlObj.protocol}//${urlObj.hostname}/api/v3`;
                        sendLog(`Detected Enterprise Server (Heuristic): ${apiBase}`);
                    }

                    const zipUrl = `${apiBase}/repos/${owner}/${repo}/zipball/${branch}`;
                    sendLog(`Downloading zip from: ${zipUrl}`);

                    const headers: any = { "User-Agent": "AL-Architect-Bot" };
                    
                    // AUTH STRATEGY: Session > PAT (Env)
                    if (session?.accessToken) {
                        headers["Authorization"] = `Bearer ${session.accessToken}`;
                        sendLog("Using Active User Session (GitHub Login).");
                    } else if (process.env.GITHUB_TOKEN) {
                        headers["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
                        sendLog("Using Configured PAT (Settings).");
                    } else {
                        sendLog("Warning: No Auth Token found (Neither Session nor PAT). Private repos will fail.");
                    }

                    const resp = await fetch(zipUrl, { headers });

                    if (!resp.ok) {
                         if (resp.status === 401) throw new Error("GitHub Authentication Failed (401). Check your Token.");
                         if (resp.status === 404) throw new Error("Repository not found (404). Check URL or Token permissions.");
                         throw new Error(`Failed to download repo: ${resp.status} ${resp.statusText}`);
                    }
                    
                    const arrayBuffer = await resp.arrayBuffer();
                    const zip = new AdmZip(Buffer.from(arrayBuffer));
                    const zipEntries = zip.getEntries();
                    
                    sendLog(`Extracted ${zipEntries.length} entries.`);

                    for (const entry of zipEntries) {
                        if (entry.isDirectory) continue;
                        if (entry.entryName.includes("/.git/") || entry.entryName.includes("node_modules")) continue;
                        
                        const isValid = VALID_EXTENSIONS.some(ext => entry.entryName.toLowerCase().endsWith(ext));
                        if (isValid) {
                            filesToProcess.push({
                                name: `${repo}/${entry.entryName}`,
                                content: entry.getData().toString("utf8"),
                                type: "code"
                            });
                        }
                    }

                } else if (file) {
                    const buffer = Buffer.from(await file.arrayBuffer());
                    
                    if (file.name.endsWith(".zip")) {
                         sendLog(`Extracting ZIP: ${file.name}...`);
                         const zip = new AdmZip(buffer);
                         const entries = zip.getEntries();
                         for (const entry of entries) {
                            if (entry.isDirectory) continue;
                            const isValid = VALID_EXTENSIONS.some(ext => entry.entryName.toLowerCase().endsWith(ext));
                            if (isValid) {
                                filesToProcess.push({
                                    name: `${file.name}/${entry.entryName}`,
                                    content: entry.getData().toString("utf8"),
                                    type: "code" // Treat as code/text
                                });
                            }
                         }
                    } else if (file.name.endsWith(".pdf")) {
                        if (!pdfParse) throw new Error("PDF processing library not available.");
                        sendLog(`Parsing PDF: ${file.name}...`);
                        const pdfData = await pdfParse(buffer);
                        filesToProcess.push({
                             name: file.name,
                             content: pdfData.text,
                             type: "pdf"
                        });
                    } else {
                        filesToProcess.push({
                            name: file.name,
                            content: buffer.toString("utf8"),
                            type: "code"
                        });
                    }
                } else {
                    throw new Error("No file or GitHub URL provided");
                }

                sendLog(`Queued ${filesToProcess.length} files for processing.`);

                // 2. PROCESSING LOOP
                let totalFiles = filesToProcess.length;

                for (let i = 0; i < totalFiles; i++) {
                    const f = filesToProcess[i];
                    sendLog(`Processing [${i+1}/${totalFiles}]: ${f.name} ...`);
                    
                    await indexFile(f, useSemanticAnalysis, sendLog);
                }

                sendLog("Successfully indexed all documents!", "success");
                controller.close();

            } catch (error: any) {
                console.error("Upload error:", error);
                sendLog(`Critical Error: ${error.message}`, "error");
                controller.close();
            }
        }
    });

    return new NextResponse(stream, {
        headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    });
}
