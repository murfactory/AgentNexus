import { 
    SearchClient, 
    SearchIndexClient, 
    AzureKeyCredential,
    SearchIndex
} from "@azure/search-documents";
import { AzureOpenAI } from "openai";
import { v4 as uuidv4 } from "uuid";
import AdmZip from "adm-zip";

// Configuration
const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";
const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT!;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_KEY!;
const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
const ANALYSIS_DEPLOYMENT = process.env.AZURE_LLM_ANALYSIS_DEPLOYMENT || "gpt-4o";
const API_VERSION = process.env.AZURE_OPENAI_API_VERSION || "2024-02-15-preview"; 

const VALID_EXTENSIONS = [".al", ".md", ".txt", ".json", ".xml", ".ts", ".js", ".html", ".css", ".yaml", ".yml"];

// Helper: Chunk text
export function chunkText(text: string, chunkSize = 1000, overlap = 200) {
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        const end = Math.min(start + chunkSize, text.length);
        chunks.push(text.slice(start, end));
        start += chunkSize - overlap;
    }
    return chunks;
}

// Helper: Split AL Code
export function splitALCode(content: string, filename: string): { context: string, code: string }[] {
    const chunks: { context: string, code: string }[] = [];
    const objectRegex = /^(codeunit|page|table|report|query|xmlport|enum|interface|controladdin)\s+(\d+)?\s*"?([^"\n]+)?"?/im;
    const objectMatch = content.match(objectRegex);
    
    let objectHeader = "";
    if (objectMatch) {
         objectHeader = `${objectMatch[1]} ${objectMatch[2] || ''} "${objectMatch[3] || ''}"`.trim();
    } else {
        objectHeader = filename;
    }

    const baseContext = `File: ${filename}\nObject: ${objectHeader}`;
    const lines = content.split("\n");
    let currentChunk = "";
    let currentSignature = "Global/Properties";

    for (const line of lines) {
        const trimLine = line.trim();
        if (trimLine.match(/^(local |internal |protected )?procedure\s+/i) || trimLine.match(/^trigger\s+/i)) {
            if (currentChunk.trim().length > 50) {
                 chunks.push({
                    context: `${baseContext}\nFunction: ${currentSignature}`,
                    code: currentChunk
                 });
            }
            currentChunk = line + "\n";
            currentSignature = trimLine.replace(/\{.*/, "").trim(); 
        } else {
            currentChunk += line + "\n";
        }
    }

    if (currentChunk.trim().length > 0) {
        chunks.push({
            context: `${baseContext}\nFunction: ${currentSignature}`,
            code: currentChunk
        });
    }

    return chunks;
}

// Helper: Deep Analysis
export async function performDeepAnalysis(filename: string, content: string, client: AzureOpenAI): Promise<{ summary: string, dependencies: string[] }> {
    try {
        const prompt = `You are a Senior BC Developer. Analyze this AL file.
        Filename: ${filename}
        
        Return a JSON object with:
        - "summary": A concise business description.
        - "dependencies": A list of other BC objects this code uses.
        
        CODE:
        ${content.slice(0, 15000)} 
        `;
        
        const res = await client.chat.completions.create({
            model: ANALYSIS_DEPLOYMENT,
            messages: [{ role: "system", content: "You are a code analyzer. Respond in JSON." }, { role: "user", content: prompt }],
            response_format: { type: "json_object" }
        });

        const json = JSON.parse(res.choices[0].message.content || "{}");
        return {
            summary: json.summary || "No summary available",
            dependencies: json.dependencies || []
        };
    } catch (e) {
        console.error("Analysis Failed", e);
        return { summary: "Analysis failed", dependencies: [] };
    }
}

// Core Indexing Function
export async function indexFile(
    file: { name: string, content: string | Buffer, type: string },
    useSemanticAnalysis: boolean,
    sendLog: (msg: string, status?: "processing" | "success" | "error") => void
) {
    // FIX: Temporarily unset OPENAI_BASE_URL to prevent the "mutually exclusive" error
    // caused by the SDK picking up the environment variable automatically.
    const tempBaseUrl = process.env.OPENAI_BASE_URL;
    delete process.env.OPENAI_BASE_URL;

    const openai = new AzureOpenAI({
        apiKey: AZURE_OPENAI_KEY,
        endpoint: AZURE_OPENAI_ENDPOINT,
        apiVersion: API_VERSION,
    });

    // Restore it immediately (though it might be too late for parallel reqs, acceptable for local dev scope)
    if (tempBaseUrl) process.env.OPENAI_BASE_URL = tempBaseUrl;

    const searchClient = new SearchClient(SEARCH_ENDPOINT, INDEX_NAME, new AzureKeyCredential(SEARCH_KEY));
    const chunksToUpload: any[] = [];

    // AI Analysis
    let summary = "";
    let dependencies: string[] = [];
    
    if (useSemanticAnalysis && file.type === "code") {
            sendLog(`  > AI Analyzing logic...`);
            const analysis = await performDeepAnalysis(file.name, file.content as string, openai);
            summary = analysis.summary;
            dependencies = analysis.dependencies;
            
            const overviewText = `FILE OVERVIEW: ${file.name}\nTYPE: ${file.name.split('.').pop()}\n\nSUMMARY:\n${summary}\n\nDEPENDENCIES:\n${dependencies.join(", ")}`;
            const emb = await openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: overviewText });
            
            chunksToUpload.push({
                id: uuidv4(),
                content: overviewText,
                content_vector: emb.data[0].embedding,
                metadata_source: file.name,
                metadata_object: "Overview",
                metadata_type: "AI-Overview"
            });
    }

    // Chunking
    let fileChunks: { context: string, code: string }[] = [];
    
    // Check if .txt file contains AL code signatures
    const isALContent = (file.name.toLowerCase().endsWith(".al") || 
                        (file.name.toLowerCase().endsWith(".txt") && 
                         (file.content as string).match(/^(codeunit|page|table|report|query|xmlport|enum|interface|controladdin|procedure|trigger)\s+/im)));

    if (isALContent) {
        fileChunks = splitALCode(file.content as string, file.name);
    } else if (file.type === "pdf") {
        // Increase chunk size for PDF to keep more context together
        const texts = chunkText(file.content as string, 2000, 400); 
        fileChunks = texts.map(t => ({ context: `File: ${file.name}\nObject: PDF Document`, code: t }));
    } else {
        // Increase chunk size for generic text
        const texts = chunkText(file.content as string, 2000, 400);
        fileChunks = texts.map(t => ({ context: `File: ${file.name}`, code: t }));
    }

    // Embedding & Queuing
    sendLog(`  > Chunked into ${fileChunks.length} parts. Generating Embeddings...`);
    for (const [idx, chunk] of fileChunks.entries()) {
            const combinedText = `${chunk.context}\n${useSemanticAnalysis ? `AI Summary: ${summary}\n` : ''}---\n${chunk.code}`;
            
            // Log every 5 chunks to show progress without spamming
            if (idx % 5 === 0) sendLog(`  > Embedding chunk ${idx + 1}/${fileChunks.length}...`);
            
            const embRes = await openai.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: combinedText });
            
            chunksToUpload.push({
                id: uuidv4(),
                content: combinedText,
            content_vector: embRes.data[0].embedding,
            metadata_source: file.name,
            metadata_object: chunk.context.split("\n")[1] || "Unknown",
            metadata_type: "Code-Chunk"
            });
    }

    // Upload
    if (chunksToUpload.length > 0) {
        await searchClient.uploadDocuments(chunksToUpload);
    }
}

export async function ensureIndexExists(sendLog: (msg: string) => void) {
     try {
        const indexClient = new SearchIndexClient(SEARCH_ENDPOINT, new AzureKeyCredential(SEARCH_KEY));
        const indexDefinition: SearchIndex = {
            name: INDEX_NAME,
            fields: [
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
                { name: "metadata_object", type: "Edm.String", filterable: true },
                { name: "metadata_type", type: "Edm.String", filterable: true }
            ],
            vectorSearch: {
                algorithms: [
                    { name: "my-hnsw-algo", kind: "hnsw" }
                ],
                profiles: [
                    { 
                        name: "my-vector-profile", 
                        algorithmConfigurationName: "my-hnsw-algo" 
                    }
                ]
            },
            semanticSearch: {
                configurations: [
                    {
                        name: "default",
                        prioritizedFields: {
                            titleField: { name: "metadata_source" },
                            contentFields: [{ name: "content" }]
                        }
                    }
                ]
            }
        };
        await indexClient.createOrUpdateIndex(indexDefinition);
        sendLog(`Index '${INDEX_NAME}' check/update complete.`);
    } catch (e: any) {
        sendLog(`Warning: Index update failed: ${e.message}`);
    }
}
