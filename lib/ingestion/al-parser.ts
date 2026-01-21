import { ChunkType, IngestionMetadata } from "./types";

interface ALChunk {
    code: string;
    type: ChunkType;
    signature?: string;
    lineStart?: number;
    lineEnd?: number;
    isLarge?: boolean;
}

// Regex Patterns
const OBJECT_HEADER_REGEX = /^(codeunit|table|page|report|query|enum|interface|permissionse[t|x][a-z]*)\s+(\d+)\s+"?([^"\n\r]+)"?/i;
const VAR_BLOCK_REGEX = /var\s+([\s\S]*?)(?=\s*(trigger|procedure|local procedure|internal procedure))/i;
const PROCEDURE_REGEX = /((?:local |internal )?procedure\s+[^(\n]+\([^)]*\).*?)(?=\s*(?:local |internal )?procedure|trigger|\Z)/gis;
const TRIGGER_REGEX = /(trigger\s+[^(\n]+\([^)]*\).*?)(?=\s*(?:local |internal )?procedure|trigger|\Z)/gis;

export function parseALFile(content: string, filename: string): { 
    objectHeader: string;
    globalVars: string;
    chunks: ALChunk[];
    objectInfo?: { type: string, id: number, name: string },
    flowFields: { id: number, name: string, formula: string }[]
} {
    const lines = content.split('\n');
    let objectHeader = "";
    let globalVars = "";
    let objectInfo = undefined;

    // 1. Extract Object Header
    const firstLines = content.slice(0, 500); // Check first 500 chars for header
    const headerMatch = firstLines.match(OBJECT_HEADER_REGEX);
    if (headerMatch) {
        objectHeader = headerMatch[0];
        objectInfo = {
            type: headerMatch[1],
            id: parseInt(headerMatch[2]),
            name: headerMatch[3]
        };
    }

    // 2. Extract Global Vars (Approximation: Content between object start and first procedure/trigger)
    // This is tricky with Regex alone for full accuracy, but we assume 'var' comes before logic.
    const varMatch = content.match(VAR_BLOCK_REGEX);
    if (varMatch) {
         // We construct a fake var block for context
         globalVars = `var\n${varMatch[1]}`;
    }

    const chunks: ALChunk[] = [];

    // 3. Extract Procedures
    // We use a sticky loop or matchAll
    
    // Combine Procedure and Trigger Regex for a unified split approach? 
    // Actually, simple split by "procedure" might be safer.
    
    // Let's use a robust line-scanner for "Micro-Granularity" to get line numbers correct
    // (Regex is fast but hard to get line numbers from unless using stickies)
    
    let currentChunkLines: string[] = [];
    let currentStartLine = 1;
    let inMethod = false;
    let methodSignature = "";

    // Naive Line Scanner for robustness
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        const isMethodStart = 
            /^(local |internal )?procedure\s+.+/.test(trimmed) || 
            /^trigger\s+.+/.test(trimmed);

        if (isMethodStart) {
            // Push previous chunk if exists
            if (currentChunkLines.length > 0 && inMethod) {
                chunks.push({
                    code: currentChunkLines.join('\n'),
                    type: 'procedure_logic',
                    signature: methodSignature,
                    lineStart: currentStartLine,
                    lineEnd: i, 
                    isLarge: (i - currentStartLine) > 200 // > 200 Lines triggers Summarization
                });
            }
            // Start new chunk
            currentChunkLines = [line];
            currentStartLine = i + 1;
            methodSignature = trimmed;
            inMethod = true;
        } else {
            if (inMethod) {
                currentChunkLines.push(line);
            }
            // If not in method (top level props, vars), we basically ignore it for "Chunsk" 
            // OR we treat it as "Metadata/Global" chunk?
            // Actually, context stitching handles the global stuff. 
            // We just want the executable logic in chunks.
        }
    }
    
    // Push last chunk
    if (currentChunkLines.length > 0 && inMethod) {
        chunks.push({
            code: currentChunkLines.join('\n'),
            type: 'procedure_logic',
            signature: methodSignature,
            lineStart: currentStartLine,
            lineEnd: lines.length,
            isLarge: (lines.length - currentStartLine) > 200
        });
    }

    // 4. Extract FlowFields (Metadata)
    // We look for 'field(ID; Name; Type)' followed by 'FieldClass = FlowField' and 'CalcFormula = ...'
    // This is a bit complex for Regex, but we can try a multi-line match within the 'fields' block.
    
    interface FlowField {
        id: number;
        name: string;
        formula: string;
    }
    const flowFields: FlowField[] = [];

    // Simple robust scan: Look for lines with 'CalcFormula'
    // Then backtrack to find the field definition? Or just forward scan?
    // Let's use a specialized regex for field properties.
    
    // Regex to capture: field(1; "Balance Due"; Decimal) ... CalcFormula = Sum("Cust. Ledger Entry"."Remaining Amount" ...)
    const FLOWFIELD_REGEX = /field\(\s*(\d+)\s*;\s*"?([^";]+)"?\s*;.*?\)\s*{[^}]*?FieldClass\s*=\s*FlowField[^}]*?CalcFormula\s*=\s*([^}]+)/gis;
    
    // Scan global vars/fields part (everything before first procedure)
    const metadataSection = content.split(/procedure|trigger/i)[0]; 
    
    const matches = metadataSection.matchAll(FLOWFIELD_REGEX);
    for (const match of matches) {
        flowFields.push({
            id: parseInt(match[1]),
            name: match[2],
            formula: match[3].trim().replace(/;\s*$/, '') // Remove trailing semicolon
        });
    }

    return {
        objectHeader,
        globalVars,
        chunks,
        objectInfo,
        flowFields // Return extracted FlowFields
    };
}

/**
 * Context Stitching: Adds Header + Vars to the code chunk
 */
export function enrichChunk(chunk: ALChunk, header: string, vars: string): string {
    return `// Context: ${header}\n${vars}\n\n// Logic:\n${chunk.code}`;
}
