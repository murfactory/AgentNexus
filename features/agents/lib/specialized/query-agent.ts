/**
 * Specialized Agent for Query Interpretation.
 * Translates German business terms to English AL technical terms.
 */
export class QueryAgent {

    private glossary: Record<string, string> = {
        "debitor": "Customer",
        "kreditor": "Vendor",
        "artikel": "Item",
        "verkauf": "Sales Header",
        "einkauf": "Purchase Header",
        "auftrag": "Order",
        "rechnung": "Invoice"
    };

    /**
     * Reformulates a user query for better RAG retrieval.
     */
    async interpret(query: string): Promise<string> {
        let enhancedQuery = query;

        // Simple Glossary Replacement
        for (const [german, english] of Object.entries(this.glossary)) {
            const regex = new RegExp(`\\b${german}\\b`, "gi");
            if (regex.test(query)) {
                console.log(`[QueryAgent] Translating '${german}' -> '${english}'`);
                enhancedQuery += ` (${english})`;
            }
        }

        return enhancedQuery;
    }
}

export const queryAgent = new QueryAgent();
