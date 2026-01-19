import { NextRequest, NextResponse } from "next/server";
import { 
    SearchClient, 
    SearchIndexClient, 
    AzureKeyCredential,
    SearchIndex
} from "@azure/search-documents";
import { AzureOpenAI } from "openai";
import { v4 as uuidv4 } from "uuid";

// Force Node.js runtime for pdf-parse (which depends on fs)
export const runtime = "nodejs";

// moved pdf-parse require to POST to avoid load issues

// --- CONFIGURATION ---
const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT!;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_KEY!;
const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
const API_VERSION = process.env.AZURE_OPENAI_API_VERSION || "2023-05-15"; 

if (!SEARCH_ENDPOINT || !SEARCH_KEY || !AZURE_OPENAI_ENDPOINT || !AZURE_OPENAI_KEY) {
    console.error("Missing Environment Variables for Azure Services");
} 

// Helper: Chunk text
function chunkText(text: string, chunkSize = 1000, overlap = 200) {
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        const end = Math.min(start + chunkSize, text.length);
        chunks.push(text.slice(start, end));
        start += chunkSize - overlap;
    }
    return chunks;
}

// Ensure Index Exists with Correct Schema
async function ensureIndexExists(sendLog: (msg: string) => void) {
    try {
        const indexClient = new SearchIndexClient(SEARCH_ENDPOINT, new AzureKeyCredential(SEARCH_KEY));
        
// (Simplified: We just call createOrUpdateIndex below)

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

        // Use createOrUpdateIndex to ensure schema updates (like adding semantic config) are applied
        await indexClient.createOrUpdateIndex(indexDefinition);
        sendLog(`Index '${INDEX_NAME}' check/update complete.`);
        
    } catch (e: any) {
        console.error("Index check failed:", e);
        // Don't throw, just log warning, as the index might already exist and work partially
        sendLog(`Warning: Index update failed (might be in use): ${e.message}`);
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const url = new URL(req.url);
        const filename = url.searchParams.get("filename");
        
        if (!filename) {
            return NextResponse.json({ error: "Filename required" }, { status: 400 });
        }

        const searchClient = new SearchClient(
            SEARCH_ENDPOINT,
            INDEX_NAME,
            new AzureKeyCredential(SEARCH_KEY)
        );

        // 1. Find all chunks belonging to this file
        const searchResults = await searchClient.search("*", {
            filter: `metadata_source eq '${filename}'`,
            select: ["id"],
            top: 1000 // Handle pagination if >1000 chunks likely
        });

        const documentsToDelete = [];
        for await (const result of searchResults.results) {
            documentsToDelete.push({ id: (result.document as any).id });
        }

        if (documentsToDelete.length === 0) {
            return NextResponse.json({ message: "No documents found to delete." }, { status: 404 });
        }

        // 2. Delete them
        await searchClient.deleteDocuments(documentsToDelete);

        return NextResponse.json({ 
            message: `Successfully deleted ${documentsToDelete.length} chunks for file '${filename}'.` 
        });

    } catch (error: any) {
        console.error("Delete error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function GET(req: NextRequest) {
    try {
        const searchClient = new SearchClient(
            SEARCH_ENDPOINT,
            INDEX_NAME,
            new AzureKeyCredential(SEARCH_KEY)
        );

        // Use facets to get unique filenames (metadata_source)
        // requesting count:1000 to get up to 1000 unique files
        const searchResults = await searchClient.search("*", {
            facets: ["metadata_source,count:1000"],
            top: 0 
        });

        const files = searchResults.facets?.metadata_source?.map(f => ({
            name: f.value,
            count: f.count
        })) || [];

        return NextResponse.json({ files });

    } catch (error: any) {
        // If index doesn't exist yet, return empty list
        if (error.statusCode === 404) {
             return NextResponse.json({ files: [] });
        }
        console.error("List files error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    // Lazy load pdf-parse
    const pdf = require("pdf-parse");
    
    const encoder = new TextEncoder();
    
    // Create a streaming response
    const stream = new ReadableStream({
        async start(controller) {
            const sendLog = (msg: string, status: "processing" | "success" | "error" = "processing") => {
                const data = JSON.stringify({ log: msg, status });
                controller.enqueue(encoder.encode(`data: ${data}\n\n`));
            };

            try {
                sendLog("Initializing processing...");

                // Check/Create Index FIRST
                await ensureIndexExists((msg) => sendLog(msg));

                const formData = await req.formData();
                const file = formData.get("file") as File;

                if (!file) {
                    throw new Error("No file uploaded");
                }

                // 1. Read PDF
                sendLog(`Reading PDF: ${file.name}...`);
                const arrayBuffer = await file.arrayBuffer();
                const buffer = Buffer.from(arrayBuffer);
                
                const pdfData = await pdf(buffer);
                const fullText = pdfData.text;
                sendLog(`PDF extracted. Valid text length: ${fullText.length} chars.`);

                // 2. Chunking
                const chunks = chunkText(fullText);
                sendLog(`Created ${chunks.length} text chunks.`);

                // 3. Setup Clients
                const openai = new AzureOpenAI({
                    apiKey: AZURE_OPENAI_KEY,
                    endpoint: AZURE_OPENAI_ENDPOINT,
                    apiVersion: API_VERSION
                });

                const searchClient = new SearchClient(
                    SEARCH_ENDPOINT,
                    INDEX_NAME,
                    new AzureKeyCredential(SEARCH_KEY)
                );

                // 4. Processing & Uploading
                let documentsToUpload: any[] = [];
                
                for (let i = 0; i < chunks.length; i++) {
                    const chunk = chunks[i].replace(/\n/g, " ");
                    
                    try {
                        // Generate Embedding
                        const embeddingResponse = await openai.embeddings.create({
                            model: EMBEDDING_DEPLOYMENT,
                            input: chunk
                        });
                        
                        const vector = embeddingResponse.data[0].embedding;

                        documentsToUpload.push({
                            id: uuidv4(),
                            content: chunk,
                            content_vector: vector,
                            metadata_source: file.name,
                            metadata_object: "Documentation",
                            metadata_type: "PDF-Text"
                        });

                        // Batch Upload (every 10 or last one)
                        if (documentsToUpload.length >= 5 || i === chunks.length - 1) {
                            sendLog(`Indexing batch ${(i + 1) / 5} ...`); // Approximate progress log
                            await searchClient.uploadDocuments(documentsToUpload);
                            documentsToUpload = []; // Reset batch
                        }

                    } catch (err: any) {
                        sendLog(`Error processing chunk ${i}: ${err.message}`, "error");
                        console.error(err);
                    }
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
