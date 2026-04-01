import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import AdmZip from "adm-zip";
import { SearchClient, AzureKeyCredential } from "@azure/search-documents";
import { indexContent, ensureIndexExists } from "../service";

export const runtime = "nodejs";

const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";
const VALID_EXTENSIONS = [".al", ".md", ".txt", ".json", ".xml", ".ts", ".js", ".html", ".css", ".yaml", ".yml", ".pdf"];

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("knowledge");
    if (denied) return denied;

    try {
        const body = await req.json();
        const { githubUrl, useSemanticAnalysis = false, targetIndex = INDEX_NAME } = body;

        if (!githubUrl) {
            return NextResponse.json({ error: "Missing githubUrl in body" }, { status: 400 });
        }

        const logs: string[] = [];
        const sendLog = (msg: string) => {
            console.log(`[Refresh] ${msg}`);
            logs.push(msg);
        };

        sendLog(`Starting refresh for: ${githubUrl}`);
        await ensureIndexExists(sendLog, targetIndex);

        const searchClient = new SearchClient(SEARCH_ENDPOINT, targetIndex, new AzureKeyCredential(SEARCH_KEY));

        const cleanUrl = githubUrl.replace(/\/$/, "");
        const parts = cleanUrl.split("/");
        const owner = parts[3];
        const repo = parts[4];
        const branch = cleanUrl.includes("/tree/") ? cleanUrl.split("/tree/")[1] : "main";
        
        const zipUrl = `https://api.github.com/repos/${owner}/${repo}/zipball/${branch}`;
        const webBaseUrl = `https://github.com/${owner}/${repo}/blob/${branch}`;
        sendLog(`Downloading zip from: ${zipUrl}`);

        const headers: HeadersInit = { "User-Agent": "AL-Architect-Bot" };
        if (process.env.GITHUB_TOKEN) {
            (headers as Record<string, string>)["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
        }

        const resp = await fetch(zipUrl, { headers });

        if (!resp.ok) throw new Error(`Failed to download repo: ${resp.statusText}`);
        
        const arrayBuffer = await resp.arrayBuffer();
        const zip = new AdmZip(Buffer.from(arrayBuffer));
        const zipEntries = zip.getEntries();
        
        let filesProcessed = 0;

        sendLog(`Found ${zipEntries.length} entries. Indexing valid files...`);

        for (const entry of zipEntries) {
            if (entry.isDirectory) continue;
            if (entry.entryName.includes("/.git/") || entry.entryName.includes("node_modules")) continue;
            
            const isValid = VALID_EXTENSIONS.some(ext => entry.entryName.toLowerCase().endsWith(ext));
            if (isValid) {
                const relativePath = entry.entryName.substring(entry.entryName.indexOf("/") + 1);
                const content = entry.getData().toString("utf8");
                
                await indexContent({
                    name: `${repo}/${relativePath}`,
                    content: content,
                    type: relativePath.split('.').pop() || 'unknown',
                    repoUrl: `${webBaseUrl}/${relativePath}`
                }, useSemanticAnalysis, sendLog, searchClient);
                
                filesProcessed++;
            }
        }

        sendLog(`Refresh complete. Processed ${filesProcessed} files.`);

        return NextResponse.json({ 
            message: "Refresh complete", 
            filesProcessed,
            logs 
        });

    } catch (error: any) {
        console.error("Refresh error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
