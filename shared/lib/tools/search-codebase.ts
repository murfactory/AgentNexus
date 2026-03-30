import { indexManager, KNOWN_INDICES } from "@/shared/lib/azure/index-manager";

/**
 * Searches the codebase using Azure AI Search (RAG).
 * Connects to the 'CORE' index by default (Base App + Core).
 */
export async function searchCodebase(query: string, category?: "core" | "partner" | "customer"): Promise<string> {
    try {
        console.log(`[RAG] Searching codebase for: ${query} (Category: ${category || 'ALL'})`);
        
        let targetIndices = [KNOWN_INDICES.CORE];
        if (category === "partner") targetIndices = [KNOWN_INDICES.PARTNER];
        if (category === "customer") targetIndices = [KNOWN_INDICES.CUSTOMER];
        // If undefined/null, we could search all, but for now defaulting to CORE or specific logic
        // Federated search can accept multiple.
        if (!category) targetIndices = Object.values(KNOWN_INDICES); // Search ALL logic

        // 1. Search for Learned Corrections FIRST (Data Flywheel Priority)
        const correctionResults = await indexManager.federatedSearch(
            query,
            targetIndices,
            {
                top: 2,
                filter: `metadata_type eq 'correction'`, // Prioritize corrections
                select: ["content", "metadata_object", "metadata_source"]
            }
        );

        // 2. Standard Search
        const standardResults = await indexManager.federatedSearch(
            query,
            targetIndices, 
            {
                top: 5,
                select: ["content", "metadata_object", "metadata_source"]
            }
        );

        // Combine (Unique only) - Corrections at the top
        const allResults = [...correctionResults, ...standardResults]; 
        // In a real app we would deduplicate by ID, but simple concat works for MVP demo logic

        if (!allResults || allResults.length === 0) {
            return "No relevant code or documentation found.";
        }

        // Format results for LLM consumption
        return allResults.map((r: any) => {
            const isCorrection = r.metadata_type === 'correction';
            const header = isCorrection ? "🌟 MATCHING CORRECTION (High Confidence)" : "Source";
            return `
${header}: ${r.metadata_source} (${r.metadata_object})
Content:
${r.content}
-------------------
`;
        }).join("\n");

    } catch (error: any) {
        console.error("RAG Search Failed", error);
        return `Error searching knowledge base: ${error.message}`;
    }
}
