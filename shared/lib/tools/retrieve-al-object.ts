import { indexManager, KNOWN_INDICES } from "@/shared/lib/azure/index-manager";

/**
 * Retrieves the COMPLETE source code of an AL object.
 * Useful when the agent needs the full context to understand dependencies or refactor code.
 */
export async function retrieveALObject(objectName: string, category?: "core" | "partner" | "customer"): Promise<string> {
    try {
        console.log(`[RAG] Retrieving full object: ${objectName} (Category: ${category || 'ALL'})`);
        
        let targetIndices = Object.values(KNOWN_INDICES);
        if (category === "core") targetIndices = [KNOWN_INDICES.CORE];
        if (category === "partner") targetIndices = [KNOWN_INDICES.PARTNER];
        if (category === "customer") targetIndices = [KNOWN_INDICES.CUSTOMER];

        // Search for metadata_type 'full_file' and matching object name
        const results = await indexManager.federatedSearch(
            objectName, // We search for the name
            targetIndices, 
            {
                top: 1, // We only want the BEST match
                filter: `metadata_type eq 'full_file'`, // Enforce full file
                select: ["content", "metadata_object", "metadata_source", "metadata_repo_url"]
            }
        );

        if (!results || results.length === 0) {
            return `Object '${objectName}' not found in the knowledge base (or no full-source available).`;
        }

        const match = results[0];
        
        return `
SOURCE: ${match.metadata_source}
REPO: ${match.metadata_repo_url || 'N/A'}
OBJECT: ${match.metadata_object}
---------------------------------------------------
${match.content}
---------------------------------------------------
`;

    } catch (error: any) {
        console.error("Object Retrieval Failed", error);
        return `Error retrieving object: ${error.message}`;
    }
}
