import { SearchClient } from "@azure/search-documents";

export interface GraphNode {
    id: string;
    type: string; // "Table", "Page", "Codeunit"
    name: string;
    metadata: any;
}

export async function recursiveRetrieval(
    initialResults: any[], 
    searchClient: SearchClient<any>, 
    sendLog: (msg: string) => void
): Promise<any[]> {
    const extendedResults = [...initialResults];
    const processedTables = new Set<string>();

    for (const res of initialResults) {
        const type = res.document.metadata_type; // 'semantic_summary', 'procedure_logic'
        const objectName = res.document.metadata_object;
        
        // Naive heuristic: If we found a Table, we want to know where it is used.
        // In V2 ingestion, we don't strictly have "Table Only" updates yet, but let's assume
        // we can detect it from metadata or content.
        
        // If the object name looks like a table (e.g. we presume it is one based on context)
        // Or if we specifically add metadata_object_type later. For now, let's rely on standard search.
        
        // CHECK: "Does this look like a core entity?"
        if (!processedTables.has(objectName) && type === 'semantic_summary' && (res.document.content.includes("Table") || objectName.includes("Header") || objectName.includes("Line"))) {
            processedTables.add(objectName);
            sendLog(`    > [Graph] Found Entity '${objectName}'. Recursive search for usages...`);

            // Recursive Query: Find Codeunits/Pages referring to this table
            // We search for the Table Name in other chunks content
            try {
                const graphResults = await searchClient.search(`"${objectName}"`, {
                    filter: `metadata_object ne '${objectName}'`, // Don't find the table itself
                    top: 3,
                    select: ["content", "metadata_source", "metadata_object", "metadata_type"]
                });

                // Extension Awareness: Find TableExtensions
                // Query: "extends [TableName]"
                const extensionResults = await searchClient.search(`"extends ${objectName}"`, {
                     top: 3,
                     select: ["content", "metadata_source", "metadata_object", "metadata_type", "metadata_repo_url", "metadata_line_start", "metadata_line_end"]
                });

                const combinedGraphResults = [];
                for await (const r of graphResults.results) combinedGraphResults.push(r);
                for await (const r of extensionResults.results) combinedGraphResults.push({ ...r, _is_extension: true });

                for (const graphRes of combinedGraphResults) {
                    // Only add if score is decent
                    if (graphRes.score > 2.0 || (graphRes as any)._is_extension) { 
                        extendedResults.push(graphRes);
                        if ((graphRes as any)._is_extension) {
                            sendLog(`      + Extension: ${graphRes.document.metadata_object} (extends ${objectName})`);
                        } else {
                            sendLog(`      + Linked: ${graphRes.document.metadata_object} (Type: ${graphRes.document.metadata_type})`);
                        }
                    }
                }
            } catch (e) {
                console.warn("Graph search failed", e);
            }
        }
    }

    return extendedResults;
}
