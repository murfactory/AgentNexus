import { NextRequest, NextResponse } from "next/server";
import AdmZip from "adm-zip";
import { indexFile, ensureIndexExists } from "../service";

export const runtime = "nodejs";

const VALID_EXTENSIONS = [".al", ".md", ".txt", ".json", ".xml", ".ts", ".js", ".html", ".css", ".yaml", ".yml"];

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { githubUrl, useSemanticAnalysis = false } = body;

        if (!githubUrl) {
            return NextResponse.json({ error: "Missing githubUrl in body" }, { status: 400 });
        }

        // Mock Sender (Console Log instead of Stream for now, or just simple response)
        // Since n8n expects a 200 OK with maybe a summary, we won't stream.
        // We will collect logs in an array.
        const logs: string[] = [];
        const sendLog = (msg: string) => {
            console.log(`[Refresh] ${msg}`);
            logs.push(msg);
        };

        sendLog(`Starting refresh for: ${githubUrl}`);
        await ensureIndexExists(sendLog);

        const cleanUrl = githubUrl.replace(/\/$/, "");
        const parts = cleanUrl.split("/");
        const owner = parts[3];
        const repo = parts[4];
        const branch = cleanUrl.includes("/tree/") ? cleanUrl.split("/tree/")[1] : "main";
        
        const zipUrl = `https://api.github.com/repos/${owner}/${repo}/zipball/${branch}`;
        sendLog(`Downloading zip from: ${zipUrl}`);

        const resp = await fetch(zipUrl, {
            headers: { "User-Agent": "AL-Architect-Bot" } 
        });

        if (!resp.ok) throw new Error(`Failed to download repo: ${resp.statusText}`);
        
        const arrayBuffer = await resp.arrayBuffer();
        const zip = new AdmZip(Buffer.from(arrayBuffer));
        const zipEntries = zip.getEntries();
        
        const filesToProcess = [];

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

        sendLog(`Found ${filesToProcess.length} files. Indexing...`);

        // Index Sequential or Parallel? Sequential to avoid rate limits
        for (const f of filesToProcess) {
            await indexFile(f, useSemanticAnalysis, sendLog);
        }

        return NextResponse.json({ 
            message: "Refresh complete", 
            filesProcessed: filesToProcess.length,
            logs 
        });

    } catch (error: any) {
        console.error("Refresh error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
