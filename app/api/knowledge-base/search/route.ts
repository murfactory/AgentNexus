import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { SearchClient, AzureKeyCredential } from "@azure/search-documents";

export const runtime = "nodejs";

const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";

/**
 * Knowledge Base Search API
 * 
 * Modes:
 * - list_sources: List all unique sources in the index
 * - filename: Search by filename pattern
 * - content: Get full content for a specific source
 */
export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("knowledge");
    if (denied) return denied;

    try {
        const body = await req.json();
        const { mode, query, indexName = INDEX_NAME } = body;

        const searchClient = new SearchClient(
            SEARCH_ENDPOINT,
            indexName,
            new AzureKeyCredential(SEARCH_KEY)
        );

        // MODE: LIST_SOURCES - Get all unique sources
        if (mode === "list_sources") {
            const results = await searchClient.search("*", {
                facets: ["metadata_source,count:1000"],
                top: 0
            });

            const sources = results.facets?.metadata_source?.map(f => ({
                name: f.value as string,
                count: f.count
            })) || [];

            return NextResponse.json({ 
                success: true,
                sources,
                totalSources: sources.length
            });
        }

        // MODE: FILENAME - Search by filename pattern
        if (mode === "filename") {
            if (!query) {
                return NextResponse.json({ error: "Query required for filename search" }, { status: 400 });
            }

            // Use OData filter for filename matching
            // Support wildcard patterns by using search.ismatch
            const searchResults = await searchClient.search("*", {
                filter: `search.ismatch('*${query}*', 'metadata_source')`,
                select: ["id", "content", "metadata_source", "metadata_object", "metadata_type", "metadata_line_start", "metadata_line_end"],
                top: 20
            });

            const results = [];
            for await (const result of searchResults.results) {
                results.push({
                    source: (result.document as any).metadata_source,
                    object: (result.document as any).metadata_object,
                    type: (result.document as any).metadata_type,
                    content: (result.document as any).content,
                    lineStart: (result.document as any).metadata_line_start,
                    lineEnd: (result.document as any).metadata_line_end,
                    score: result.score
                });
            }

            return NextResponse.json({
                success: true,
                query,
                results,
                totalResults: results.length
            });
        }

        // MODE: CONTENT - Get full content for a specific source
        if (mode === "content") {
            if (!query) {
                return NextResponse.json({ error: "Source name required" }, { status: 400 });
            }

            // Get all chunks for this source, prioritizing full_file type
            const searchResults = await searchClient.search("*", {
                filter: `metadata_source eq '${query}' or search.ismatch('${query}', 'metadata_source')`,
                select: ["content", "metadata_source", "metadata_type", "metadata_line_start", "metadata_line_end"],
                orderBy: ["metadata_type asc"], // full_file comes first alphabetically
                top: 50
            });

            const chunks = [];
            let fullFileContent = null;

            for await (const result of searchResults.results) {
                const doc = result.document as any;
                
                // If we find a full_file chunk, prioritize it
                if (doc.metadata_type === "full_file") {
                    fullFileContent = doc.content;
                }
                
                chunks.push({
                    type: doc.metadata_type,
                    content: doc.content,
                    lineStart: doc.metadata_line_start,
                    lineEnd: doc.metadata_line_end
                });
            }

            return NextResponse.json({
                success: true,
                source: query,
                fullContent: fullFileContent,
                chunks,
                totalChunks: chunks.length
            });
        }

        return NextResponse.json({ error: "Invalid mode. Use: list_sources, filename, or content" }, { status: 400 });

    } catch (error: any) {
        console.error("Search API error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
