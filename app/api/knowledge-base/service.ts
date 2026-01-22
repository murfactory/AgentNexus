import { 
    SearchClient, 
    SearchIndexClient, 
    AzureKeyCredential,
    SearchIndex
} from "@azure/search-documents";
import { AzureOpenAI } from "openai";
import { v4 as uuidv4 } from "uuid";
import AdmZip from "adm-zip";
import { parseALFile, enrichChunk } from "@/lib/ingestion/al-parser";
import { parseAppJson } from "@/lib/ingestion/app-parser";
import { scrubPII } from "@/lib/ingestion/file-processor";
import { checkQuota, trackUsage } from "@/lib/cost/quota-manager";
import yauzl from "yauzl";
import fs from "fs";

// ... (existing imports)
import pLimit from "p-limit";

// Configuration
const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";
const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT!;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_KEY!;
const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
// User requested specific model for Deep Research
const ANALYSIS_DEPLOYMENT = "gpt-5.2-chat"; 
const API_VERSION = process.env.AZURE_OPENAI_API_VERSION || "2024-02-15-preview"; 

const VALID_EXTENSIONS = [".al", ".md", ".txt", ".json", ".xml", ".ts", ".js", ".html", ".css", ".yaml", ".yml"];

// Helper: Chunk text
export function chunkText(text: string, chunkSize = 1500, overlap = 200) {
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        const end = Math.min(start + chunkSize, text.length);
        chunks.push(text.slice(start, end));
        start += chunkSize - overlap;
    }
    return chunks;
}

// Helper: Retry Wrapper (Exponential Backoff)
async function withRetry<T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> {
    try {
        return await fn();
    } catch (error: any) {
        if (retries > 0 && (error?.status === 429 || error?.code === '429' || error?.status >= 500)) {
            const nextDelay = delay * 2;
            console.warn(`[Retry] API Limit hit. Retrying in ${delay}ms... (Attempts left: ${retries})`);
            await new Promise(res => setTimeout(res, delay));
            return withRetry(fn, retries - 1, nextDelay);
        }
        throw error;
    }
}

// Helper: Batch Upload
async function uploadInBatches(client: SearchClient<any>, documents: any[], batchSize = 100, sendLog: (msg: string) => void) {
    if (documents.length === 0) return;
    sendLog(`  > [Batch] Uploading ${documents.length} chunks in batches of ${batchSize}...`);
    
    for (let i = 0; i < documents.length; i += batchSize) {
        const batch = documents.slice(i, i + batchSize);
        try {
             await client.uploadDocuments(batch);
        } catch (e: any) {
             console.error("Batch upload failed", e);
             sendLog(`    x [Error] Batch ${Math.floor(i/batchSize) + 1} failed: ${e.message}`);
             throw e; 
        }
    }
}

// Helper: Deep Analysis (V2 with Semantic Description)
export async function performDeepAnalysis(filename: string, content: string, client: AzureOpenAI): Promise<{ summary: string, semanticDescription: string, dependencies: string[], logicTags: string[] }> {
    try {
        const prompt = `You are a Principal BC Architect. Analyze this AL file for a High-End RAG system.
        Filename: ${filename}
        
        Return a JSON object with:
        - "summary": Concise business summary (one sentence).
        - "semanticDescription": A deep technical explanation of the business logic, data flow, and side effects. Target a senior developer.
        - "dependencies": specific Codeunits, Tables, or Enums used.
        - "logicTags": ["Posting", "Validation", "UI", "Integration", "Report", "Permissions"] (Select relevant)
        
        CODE:
        ${content.slice(0, 25000)} 
        `;
        
        // Note: Using gpt-5.2-chat as requested
        // Cost Control: Check Quota
        const estimatedTokens = Math.ceil((prompt.length + 500) / 4);
        await checkQuota(estimatedTokens);

        const res = await withRetry(() => client.chat.completions.create({
            model: ANALYSIS_DEPLOYMENT, 
            messages: [{ role: "system", content: "Respond in JSON." }, { role: "user", content: prompt }],
            response_format: { type: "json_object" }
        }));

        const contentTokens = Math.ceil((res.choices[0].message.content || "").length / 4);
        await trackUsage(ANALYSIS_DEPLOYMENT, estimatedTokens + contentTokens);

        const json = JSON.parse(res.choices[0].message.content || "{}");
        return {
            summary: json.summary || "No summary available",
            semanticDescription: json.semanticDescription || json.summary || "No description",
            dependencies: json.dependencies || [],
            logicTags: json.logicTags || []
        };
    } catch (e) {
        console.error("Analysis Failed", e);
        return { summary: "Analysis failed", semanticDescription: "", dependencies: [], logicTags: [] };
    }
}

// Inner function to handle content indexing (avoid duplicating for Zip vs Single)
export async function indexContent(
    file: { name: string, content: string | Buffer, type: string, repoUrl?: string },
    useSemanticAnalysis: boolean,
    sendLog: (msg: string, status?: "processing" | "success" | "error") => void,
    searchClient: SearchClient<any>
) {
    // Temp unset base URL
    const tempBaseUrl = process.env.OPENAI_BASE_URL;
    delete process.env.OPENAI_BASE_URL;

    const openai = new AzureOpenAI({
        apiKey: AZURE_OPENAI_KEY,
        endpoint: AZURE_OPENAI_ENDPOINT,
        apiVersion: API_VERSION,
    });

    if (tempBaseUrl) process.env.OPENAI_BASE_URL = tempBaseUrl;

    const chunksToUpload: any[] = [];

    // 1. PII Scrubbing
    let rawText = typeof file.content === 'string' ? file.content : file.content.toString('utf-8');
    if (file.type === 'pdf' && typeof file.content === 'string') {
         rawText = file.content;
    }

    const { scrubbedText, hygiene } = scrubPII(rawText);
    if (hygiene.containsSensitiveData) {
        sendLog(`  > [PII] Scrubbed sensitive data from ${file.name}`);
    }

    // --- INCREMENTAL SYNC (COST CONTROL) ---
    const crypto = require('crypto');
    const contentHash = crypto.createHash('sha256').update(scrubbedText).digest('hex');

    try {
        const existingDocs = await searchClient.search("*", {
            filter: `metadata_source eq '${file.name}' and metadata_hash eq '${contentHash}'`,
            top: 1,
            select: ["id"]
        });

        let alreadyExists = false;
        for await (const result of existingDocs.results) {
            alreadyExists = true;
            break;
        }

        if (alreadyExists) {
            sendLog(`  > [Sync] File unchanged (Hash match). Skipping.`);
            return;
        }
    } catch (e) { }

    // 2. Identify Type & Parse
    const isAppJson = file.name.endsWith("app.json");
    const isAL = file.name.endsWith(".al");

    // 3. AI Analysis (Macro-Level)
    let aiMeta: any = { summary: "", dependencies: [], logicTags: [] };
    if (useSemanticAnalysis && (isAL || file.type === "pdf") && rawText.length < 50000) {
            sendLog(`  > [AI] Deep Semantic Research (${ANALYSIS_DEPLOYMENT})...`);
            aiMeta = await performDeepAnalysis(file.name, scrubbedText, openai);
    }

    // Helper to add hash & repo
    const addMeta = (chunk: any) => ({
        ...chunk,
        metadata_hash: contentHash,
        metadata_repo_url: file.repoUrl || null
    });

    // 4. Special Handling: App.json
    if (isAppJson) {
        const appData = parseAppJson(scrubbedText);
        if (appData) {
            sendLog(`  > [DepGraph] Found App: ${appData.appName}`);
             const overviewText = `APP MANIFEST: ${appData.appName}\nPublisher: ${appData.publisher}\nDependencies: ${appData.dependencies.map(d => d.name).join(", ")}`;
             const emb = await withRetry(() => openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: overviewText }));
             await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(overviewText.length / 4));
             await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(overviewText.length / 4));

             chunksToUpload.push(addMeta({
                id: uuidv4(),
                content: overviewText,
                content_vector: emb.data[0].embedding,
                metadata_source: file.name,
                metadata_object: "AppManifest",
                metadata_type: "dependency_graph",
                metadata_dependencies: appData.dependencies.map(d => d.id)
             }));
        }
    }

    // 5. Handling AL Code (Micro-Granularity)
    if (isAL) {
        const alData = parseALFile(scrubbedText, file.name);
        sendLog(`  > [AL-Parser] Found ${alData.chunks.length} logical blocks.`);

        if (aiMeta.summary) {
             const overviewText = `OBJECT OVERVIEW: ${file.name}\nLogic Tags: ${aiMeta.logicTags.join(", ")}\n\n${aiMeta.semanticDescription}\n\n${aiMeta.summary}`;
             const emb = await withRetry(() => openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: overviewText }));
             await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(overviewText.length / 4));
             chunksToUpload.push(addMeta({
                id: uuidv4(),
                content: overviewText,
                content_vector: emb.data[0].embedding,
                metadata_source: file.name,
                metadata_object: alData.objectInfo?.name || "Unknown",
                metadata_type: "semantic_summary",
                metadata_dependencies: aiMeta.dependencies,
                metadata_logic_tags: aiMeta.logicTags // Pass tags for semantic filtering
             }));
        }

        for (const [idx, chunk] of alData.chunks.entries()) {
             const enrichedCode = enrichChunk(chunk, alData.objectHeader, alData.globalVars);

             // 5a. Recursive Summarization for Large Chunks
             if (chunk.isLarge) {
                 sendLog(`    > [AI] Summarizing large procedure: ${chunk.signature?.substring(0, 50)}... (${chunk.lineEnd! - chunk.lineStart!} lines)`);
                 try {
                     const combinedInput = enrichedCode.slice(0, 15000) + "Summarize the following AL procedure logic...";
                     const estTokens = Math.ceil(combinedInput.length / 4);
                     await checkQuota(estTokens);

                      const summaryRes = await withRetry(() => openai.chat.completions.create({
                          model: ANALYSIS_DEPLOYMENT, // gpt-5.2-chat
                          messages: [
                              { role: "system", content: "Summarize the following AL procedure logic in 1-2 concise technical sentences. Focus on data modifications and critical validations." },
                              { role: "user", content: enrichedCode.slice(0, 15000) } // Limit context just in case
                          ]
                      }));

                     const sumOutputTokens = Math.ceil((summaryRes.choices[0].message.content || "").length / 4);
                     await trackUsage(ANALYSIS_DEPLOYMENT, estTokens + sumOutputTokens);

                     const startLine = chunk.lineStart || 0;
                      const summaryText = `SUMMARY (Recurisve): ${chunk.signature}\n\n${summaryRes.choices[0].message.content}`;
                      const summaryEmb = await withRetry(() => openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: summaryText }));
                      await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(summaryText.length / 4));

                     chunksToUpload.push(addMeta({
                        id: uuidv4(),
                        content: summaryText,
                        content_vector: summaryEmb.data[0].embedding,
                        metadata_source: file.name,
                        metadata_object: alData.objectInfo?.name || "Unknown",
                        metadata_type: "recursive_summary", // New Type
                        metadata_line_start: chunk.lineStart,
                        metadata_line_end: chunk.lineEnd
                     }));
                 } catch (e) {
                     console.warn("Recursive summarization failed", e);
                 }
             }

              const embRes = await withRetry(() => openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: enrichedCode }));
             await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(enrichedCode.length / 4));

             chunksToUpload.push(addMeta({
                id: uuidv4(),
                content: enrichedCode,
                content_vector: embRes.data[0].embedding,
                metadata_source: file.name,
                metadata_object: alData.objectInfo?.name || "Unknown",
                metadata_type: "procedure_logic",
                metadata_line_start: chunk.lineStart,
                metadata_line_end: chunk.lineEnd
             }));
        }

        // 5b. Index FlowFields logic
        if (alData.flowFields && alData.flowFields.length > 0) {
            sendLog(`    > [AL-Parser] Found ${alData.flowFields.length} FlowFields.`);
            for (const ff of alData.flowFields) {
                const ffContent = `FLOWFIELD DEFINITION\nObject: ${alData.objectInfo?.name}\nField: ${ff.name} (ID: ${ff.id})\nComputation Logic: ${ff.formula}`;
                const embRes = await withRetry(() => openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: ffContent }));
                await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(ffContent.length / 4));

                chunksToUpload.push(addMeta({
                    id: uuidv4(),
                    content: ffContent,
                    content_vector: embRes.data[0].embedding,
                    metadata_source: file.name,
                    metadata_object: alData.objectInfo?.name || "Unknown",
                    metadata_type: "flowfield_logic",
                }));
            }
        }
    } else if (!isAppJson) {
        // 6. Generic Files
        const texts = chunkText(scrubbedText, 1500, 200);

        for (const [idx, t] of texts.entries()) {
             const combinedText = `File: ${file.name}\n\n${t}`;
             const embRes = await withRetry(() => openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: combinedText }));
             await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(combinedText.length / 4));

             chunksToUpload.push(addMeta({
                id: uuidv4(),
                content: combinedText,
                content_vector: embRes.data[0].embedding,
                metadata_source: file.name,
                metadata_object: "Document",
                metadata_type: "documentation_text",
                metadata_pii_scrubbed: hygiene.piiScrubbed
             }));
        }
    }

    // Upload
    if (chunksToUpload.length > 0) {
        // First, delete old chunks for this file if we are updating (detected by filename, but hash mismatch implies change)
        // Since we are creating new UUIDs, we MUST delete old ones to avoid duplicates.
        // Wait, if hash matched we returned early. If we are here, hash failed or didn't exist.
        // So we should delete all documents with this metadata_source.
        try {
            const docsToDelete = [];
            const oldDocs = await searchClient.search("*", { filter: `metadata_source eq '${file.name}'`, select: ["id"] });
            for await (const doc of oldDocs.results) docsToDelete.push({ id: (doc.document as any).id });
            if (docsToDelete.length > 0) {
                // sendLog(`  > Cleaning up ${docsToDelete.length} old chunks...`);
                await searchClient.deleteDocuments(docsToDelete);
            }
        } catch (e) {
            console.warn("Cleanup failed", e);
        }

        await uploadInBatches(searchClient, chunksToUpload, 100, sendLog);
    }
}
async function indexZipFromDisk(filePath: string, originalFilename: string, useDeepAnalysis: boolean, sendLog: (msg: string) => void, searchClient: SearchClient<any>) {
    return new Promise<void>((resolve, reject) => {
        yauzl.open(filePath, { lazyEntries: true }, (err, zipfile) => {
            if (err) return reject(err);
            
            sendLog(`Opened ZIP stream for ${originalFilename}. Entry count: ${zipfile.entryCount}`);
            
            // Generate tasks (We process sequentially or with limited concurrency to save RAM)
            // Actually, yauzl is sequential by nature of the stream unless we buffer. 
            // We will read one entry, process it, then read next.
            
            zipfile.readEntry();
            
            zipfile.on("entry", (entry) => {
                if (/\/$/.test(entry.fileName)) {
                    // Directory
                    zipfile.readEntry();
                } else {
                    const ext = "." + entry.fileName.split('.').pop()?.toLowerCase();
                    if (!VALID_EXTENSIONS.includes(ext)) {
                        zipfile.readEntry();
                        return;
                    }

                    // Open Stream for this entry
                    zipfile.openReadStream(entry, async (err, readStream) => {
                        if (err) return reject(err);
                        
                        // We still need to read the entry content into memory to index it, 
                        // BUT we only hold ONE file's content in memory at a time, not the whole ZIP.
                        const chunks: any[] = [];
                        readStream.on("data", (chunk) => chunks.push(chunk));
                        readStream.on("end", async () => {
                             const contentBuffer = Buffer.concat(chunks);
                             const content = contentBuffer.toString("utf-8");
                             
                             const validEntryName = entry.fileName.startsWith("/") ? entry.fileName.substring(1) : entry.fileName;
                             const namespacedName = `${originalFilename}/${validEntryName}`;
                             
                             try {
                                 await indexContent({
                                    name: namespacedName,
                                    content: content,
                                    type: ext!.substring(1),
                                    repoUrl: undefined
                                 }, useDeepAnalysis, sendLog, searchClient);
                             } catch (e) {
                                 console.error(`Failed to index ${entry.fileName}`, e);
                                 sendLog(`Error indexing ${entry.fileName}: ${e}`);
                             }
                             
                             // Next
                             zipfile.readEntry();
                        });
                    });
                }
            });
            
            zipfile.on("end", () => {
                resolve();
            });
            
            zipfile.on("error", (err) => reject(err));
        });
    });
}

// Core Indexing Function (V2 Pipeline)
export async function indexFile(file: File | { name: string, path: string }, useDeepAnalysis: boolean = false, sendLog: (msg: string) => void, indexName: string = INDEX_NAME) {
    sendLog(`Processing ${file.name} for index '${indexName}'...`);

    // 1. Ensure Index Exists (Idempotent)
    await ensureIndexExists(sendLog, indexName);
    const searchClient = new SearchClient(SEARCH_ENDPOINT, indexName, new AzureKeyCredential(SEARCH_KEY));

    // CHECK IF FILE PATH (Stream-to-Disk Mode)
    if ("path" in file) {
        if (file.name.toLowerCase().endsWith(".zip")) {
            await indexZipFromDisk(file.path, file.name, useDeepAnalysis, sendLog, searchClient);
            return;
        } else {
            // Single file from disk
            const buffer = await fs.promises.readFile(file.path);
             const virtualFile = {
                name: file.name,
                content: buffer,
                type: file.name.split('.').pop() || 'unknown',
                repoUrl: undefined 
            };
            await indexContent(virtualFile, useDeepAnalysis, sendLog, searchClient);
            return;
        }
    }

    // ORIGINAL MODE (InMemory File Object)
    const buffer = Buffer.from(await (file as File).arrayBuffer());

    if (file.name.endsWith(".zip")) {
        // Unzip and process
        const zip = new AdmZip(buffer);
        const zipEntries = zip.getEntries();
        sendLog(`Found ${zipEntries.length} entries in ZIP.`);

        const limit = pLimit(5); // Concurrency Limit: 5 files at a time

        const tasks = zipEntries.map(entry => {
            if (entry.isDirectory || !VALID_EXTENSIONS.includes("." + entry.name.split('.').pop())) return null;
            
            return limit(async () => {
                 const content = entry.getData().toString('utf-8');
                 // Namespace the file: ZIPNAME / FOLDER / FILENAME
                 const validEntryName = entry.entryName.startsWith("/") ? entry.entryName.substring(1) : entry.entryName;
                 const namespacedName = `${file.name}/${validEntryName}`;
                 
                 const virtualFile = {
                    name: namespacedName,
                    content: content,
                    type: entry.name.split('.').pop() || 'unknown',
                    repoUrl: undefined 
                 };
                 await indexContent(virtualFile, useDeepAnalysis, sendLog, searchClient); 
            });
        }).filter(t => t !== null);

        await Promise.all(tasks);
    } else {
        // Single File
        const virtualFile = {
            name: file.name,
            content: buffer,
            type: file.name.split('.').pop() || 'unknown',
            repoUrl: undefined // Single files don't have a direct repoUrl in this context
        };
        await indexContent(virtualFile, useDeepAnalysis, sendLog, searchClient);
    }
}

export async function ensureIndexExists(sendLog: (msg: string) => void, indexName: string = INDEX_NAME) {
     try {
        const indexClient = new SearchIndexClient(SEARCH_ENDPOINT, new AzureKeyCredential(SEARCH_KEY));
        
        // V2 Schema Definition
        const newFields: any[] = [
            { name: "id", type: "Edm.String", key: true, filterable: true },
            { name: "content", type: "Edm.String", searchable: true },
            {
                name: "content_vector",
                type: "Collection(Edm.Single)",
                searchable: true,
                vectorSearchDimensions: 3072,
                vectorSearchProfileName: "my-vector-profile"
            },
            { name: "metadata_source", type: "Edm.String", filterable: true, facetable: true },
            { name: "metadata_object", type: "Edm.String", filterable: true, facetable: true },
            { name: "metadata_type", type: "Edm.String", filterable: true, facetable: true },
            { name: "metadata_dependencies", type: "Collection(Edm.String)", filterable: true },
            { name: "metadata_logic_tags", type: "Collection(Edm.String)", filterable: true, facetable: true }, // [NEW] Semantic Tags
            { name: "metadata_pii_scrubbed", type: "Edm.Boolean", filterable: true },
            { name: "metadata_hash", type: "Edm.String", filterable: true },
            { name: "metadata_repo_url", type: "Edm.String", filterable: true },
            { name: "metadata_line_start", type: "Edm.Int32", filterable: true },
            { name: "metadata_line_end", type: "Edm.Int32", filterable: true }
        ];

        let indexDef: SearchIndex;

        try {
            // 1. Try to get existing index
            const existingIndex = await indexClient.getIndex(indexName);
            // sendLog(`Index '${indexName}' found. Merging schema...`);
            
            // 2. Merge Fields
            const existingFieldNames = new Set(existingIndex.fields.map(f => f.name));
            const mergedFields = [...existingIndex.fields];

            for (const field of newFields) {
                if (!existingFieldNames.has(field.name)) {
                    sendLog(`Schema Update: Adding new field '${field.name}' to '${indexName}'...`);
                    mergedFields.push(field);
                }
            }

            indexDef = {
                ...existingIndex,
                fields: mergedFields,
                // Ensure vector search config is present (Azure allows adding this if missing)
                vectorSearch: existingIndex.vectorSearch || {
                    algorithms: [{ name: "my-hnsw-algo", kind: "hnsw" }],
                    profiles: [{ name: "my-vector-profile", algorithmConfigurationName: "my-hnsw-algo" }]
                },
                semanticSearch: existingIndex.semanticSearch || {
                    configurations: [{
                        name: "default",
                        prioritizedFields: {
                            titleField: { name: "metadata_object" },
                            contentFields: [{ name: "content" }],
                            keywordsFields: [
                                { name: "metadata_type" },
                                { name: "metadata_logic_tags" }
                            ]
                        }
                    }]
                }
            };

        } catch (e: any) {
            if (e.statusCode === 404) {
                 // 3. Create New if not exists
                 sendLog(`Index '${indexName}' not found. Creating new V2 index...`);
                 indexDef = {
                    name: indexName,
                    fields: newFields,
                    vectorSearch: {
                        algorithms: [{ name: "my-hnsw-algo", kind: "hnsw" }],
                        profiles: [{ name: "my-vector-profile", algorithmConfigurationName: "my-hnsw-algo" }]
                    },
                    semanticSearch: {
                        configurations: [{
                            name: "default",
                            prioritizedFields: {
                                titleField: { name: "metadata_object" },
                                contentFields: [{ name: "content" }]
                            }
                        }]
                    }
                };
            } else {
                throw e;
            }
        }

        await indexClient.createOrUpdateIndex(indexDef);
        // sendLog(`Index '${indexName}' check/update complete.`);

    } catch (e: any) {
        sendLog(`Warning: Index update failed: ${e.message}`);
        // Consider aborting here if schema is critical
        if (e.message.includes("cannot be changed")) {
             sendLog("CRITICAL: Schema conflict for existing field. New fields might not have been added.");
        }
    }
}
