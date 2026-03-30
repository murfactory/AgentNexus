/**
 * Analyzes AL code to extract semantic relationships.
 * This enhances the Knowledge Graph by linking related objects.
 */
export class RelationshipExtractor {

    /**
     * Extracts "TableRelation" and "Extends" links from AL source code.
     */
    extractRelationships(alCode: string): string[] {
        const relationships: string[] = [];
        
        // Regex for TableRelation
        // Example: TableRelation = "Customer";
        const relationRegex = /TableRelation\s*=\s*"([^"]+)"/g;
        let match;
        while ((match = relationRegex.exec(alCode)) !== null) {
            relationships.push(`RELATION:ToTable:${match[1]}`);
        }

        // Regex for Extends (TableExtension, PageExtension)
        // Example: tableextension 50100 MyExtension extends Customer
        const extendsRegex = /extends\s+("?[a-zA-Z0-9 _]+"?)(\s|\/\/|$)/;
        const extendsMatch = alCode.match(extendsRegex);
        if (extendsMatch) {
            relationships.push(`EXTENDS:${extendsMatch[1].replace(/"/g, "")}`);
        }

        return relationships;
    }
}

export const relationshipExtractor = new RelationshipExtractor();
