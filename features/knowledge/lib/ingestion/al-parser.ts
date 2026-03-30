import { ChunkType, IngestionMetadata } from "./types";

interface ALChunk {
    code: string;
    type: ChunkType | 'table_fields' | 'page_layout' | 'full_file' | 'report_dataset' | 'query_definition';
    signature?: string;
    lineStart?: number;
    lineEnd?: number;
    isLarge?: boolean;
}

// Extended field interface for all table fields
interface TableField {
    id: number;
    name: string;
    dataType: string;
    fieldClass?: 'Normal' | 'FlowField' | 'FlowFilter';
    calcFormula?: string;
    tableRelation?: string;
}

// Page field interface
interface PageField {
    sourceExpr: string;
    caption?: string;
}

// CalcFields usage tracking
interface CalcFieldsUsage {
    methodName: string;
    fields: string[];
    lineNumber: number;
}

// Regex Patterns
const OBJECT_HEADER_REGEX = /^(codeunit|table|page|report|query|enum|interface|permissionset|permissionsetextension|tableextension|pageextension|reportextension|enumextension|controladdin|profile|xmlport|requestpage)\s+(\d+)\s+"?([^"\n\r]+)"?/i;
const EXTENDS_REGEX = /extends\s+"?([^"\n\r]+)"?/i;
const VAR_BLOCK_REGEX = /var\s+([\s\S]*?)(?=\s*(trigger|procedure|local procedure|internal procedure))/i;

export function parseALFile(content: string, filename: string): { 
    objectHeader: string;
    globalVars: string;
    chunks: ALChunk[];
    objectInfo?: { type: string, id: number, name: string, extendsObject?: string },
    flowFields: { id: number, name: string, formula: string }[];
    tableFields: TableField[];
    pageFields: PageField[];
    calcFieldsUsage: CalcFieldsUsage[];
    rawContent: string;
} {
    const lines = content.split('\n');
    let objectHeader = "";
    let globalVars = "";
    let objectInfo: { type: string, id: number, name: string, extendsObject?: string } | undefined = undefined;

    // 1. Extract Object Header
    const firstLines = content.slice(0, 800);
    const headerMatch = firstLines.match(OBJECT_HEADER_REGEX);
    if (headerMatch) {
        objectHeader = headerMatch[0];
        objectInfo = {
            type: headerMatch[1].toLowerCase(),
            id: parseInt(headerMatch[2]),
            name: headerMatch[3]
        };
        
        // Check for extends
        const extendsMatch = firstLines.match(EXTENDS_REGEX);
        if (extendsMatch) {
            objectInfo.extendsObject = extendsMatch[1];
        }
    }

    // 2. Extract Global Vars
    const varMatch = content.match(VAR_BLOCK_REGEX);
    if (varMatch) {
        globalVars = `var\n${varMatch[1]}`;
    }

    const chunks: ALChunk[] = [];
    const tableFields: TableField[] = [];
    const pageFields: PageField[] = [];
    const calcFieldsUsage: CalcFieldsUsage[] = [];
    const flowFields: { id: number, name: string, formula: string }[] = [];

    // 3. CRITICAL: Add Full-File Chunk for complete retrieval
    // This ensures the AI can always access the exact code
    chunks.push({
        code: content,
        type: 'full_file',
        signature: `Complete file: ${filename}`,
        lineStart: 1,
        lineEnd: lines.length,
        isLarge: lines.length > 500
    });

    // 4. Extract ALL Table Fields (for table and tableextension)
    if (objectInfo?.type === 'table' || objectInfo?.type === 'tableextension') {
        const FIELD_BLOCK_REGEX = /field\(\s*(\d+)\s*;\s*"?([^";]+)"?\s*;\s*([^)]+)\)\s*\{([^}]*)\}/gis;
        const fieldMatches = content.matchAll(FIELD_BLOCK_REGEX);
        
        for (const match of fieldMatches) {
            const field: TableField = {
                id: parseInt(match[1]),
                name: match[2].trim(),
                dataType: match[3].trim()
            };
            
            const properties = match[4];
            
            const fieldClassMatch = properties.match(/FieldClass\s*=\s*(Normal|FlowField|FlowFilter)/i);
            if (fieldClassMatch) {
                field.fieldClass = fieldClassMatch[1] as 'Normal' | 'FlowField' | 'FlowFilter';
            }
            
            const calcFormulaMatch = properties.match(/CalcFormula\s*=\s*([^;]+)/i);
            if (calcFormulaMatch) {
                field.calcFormula = calcFormulaMatch[1].trim();
                field.fieldClass = field.fieldClass || 'FlowField';
                flowFields.push({
                    id: field.id,
                    name: field.name,
                    formula: field.calcFormula
                });
            }
            
            const tableRelationMatch = properties.match(/TableRelation\s*=\s*([^;]+)/i);
            if (tableRelationMatch) {
                field.tableRelation = tableRelationMatch[1].trim();
            }
            
            tableFields.push(field);
        }
        
        // Create a dedicated fields chunk for easier retrieval
        if (tableFields.length > 0) {
            chunks.push({
                code: formatTableFieldsForIndex(objectInfo.name, tableFields),
                type: 'table_fields',
                signature: `Fields of ${objectInfo.type} ${objectInfo.name}`,
                lineStart: 1,
                lineEnd: lines.length
            });
        }
    }

    // 5. Extract Page/API Fields
    if (objectInfo?.type === 'page' || objectInfo?.type === 'pageextension') {
        // Standard page field pattern
        const PAGE_FIELD_REGEX = /field\(\s*"?([^";]+)"?\s*;\s*"?([^";]+)"?\s*\)/gi;
        const fieldMatches = content.matchAll(PAGE_FIELD_REGEX);
        
        for (const match of fieldMatches) {
            pageFields.push({
                sourceExpr: match[2].trim(),
                caption: match[1].trim()
            });
        }
        
        // API-style pattern: field(apiName; Rec.FieldName) or field(apiName; "Field Name")
        const API_FIELD_REGEX = /field\(\s*([a-zA-Z][a-zA-Z0-9_]*)\s*;\s*(?:Rec\.)?("?[^";)]+)"?\s*\)/gi;
        const apiMatches = content.matchAll(API_FIELD_REGEX);
        
        for (const match of apiMatches) {
            const sourceExpr = match[2].trim().replace(/"/g, '');
            if (!pageFields.find(pf => pf.sourceExpr === sourceExpr)) {
                pageFields.push({
                    sourceExpr: sourceExpr,
                    caption: match[1].trim()
                });
            }
        }
        
        if (pageFields.length > 0) {
            chunks.push({
                code: formatPageFieldsForIndex(objectInfo.name, pageFields),
                type: 'page_layout',
                signature: `Layout of ${objectInfo.type} ${objectInfo.name}`,
                lineStart: 1,
                lineEnd: lines.length
            });
        }
    }

    // 6. Extract Report Dataset
    if (objectInfo?.type === 'report' || objectInfo?.type === 'reportextension') {
        const datasetMatch = content.match(/dataset\s*\{([\s\S]*?)\n\s*\}/i);
        if (datasetMatch) {
            chunks.push({
                code: `REPORT DATASET: ${objectInfo.name}\n\n${datasetMatch[0]}`,
                type: 'report_dataset',
                signature: `Dataset of report ${objectInfo.name}`,
                lineStart: 1,
                lineEnd: lines.length
            });
        }
    }

    // 7. Extract Query Definition
    if (objectInfo?.type === 'query') {
        const elementsMatch = content.match(/elements\s*\{([\s\S]*?)\n\s*\}/i);
        if (elementsMatch) {
            chunks.push({
                code: `QUERY DEFINITION: ${objectInfo.name}\n\n${elementsMatch[0]}`,
                type: 'query_definition',
                signature: `Query elements of ${objectInfo.name}`,
                lineStart: 1,
                lineEnd: lines.length
            });
        }
    }

    // 8. Detect CalcFields Usage
    const CALCFIELDS_REGEX = /(CalcFields|SetAutoCalcFields)\s*\(([^)]+)\)/gi;
    for (let i = 0; i < lines.length; i++) {
        const fullMatch = lines[i].match(/(CalcFields|SetAutoCalcFields)\s*\(([^)]+)\)/i);
        if (fullMatch) {
            const fields = fullMatch[2]
                .split(',')
                .map(f => f.trim().replace(/"/g, '').replace(/'/g, ''))
                .filter(f => f.length > 0);
            
            calcFieldsUsage.push({
                methodName: fullMatch[1],
                fields,
                lineNumber: i + 1
            });
        }
    }

    // 9. Extract Procedures/Triggers
    let currentChunkLines: string[] = [];
    let currentStartLine = 1;
    let inMethod = false;
    let methodSignature = "";

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        const isMethodStart = 
            /^(local |internal )?procedure\s+.+/.test(trimmed) || 
            /^trigger\s+.+/.test(trimmed);

        if (isMethodStart) {
            if (currentChunkLines.length > 0 && inMethod) {
                chunks.push({
                    code: currentChunkLines.join('\n'),
                    type: 'procedure_logic',
                    signature: methodSignature,
                    lineStart: currentStartLine,
                    lineEnd: i, 
                    isLarge: (i - currentStartLine) > 200
                });
            }
            currentChunkLines = [line];
            currentStartLine = i + 1;
            methodSignature = trimmed;
            inMethod = true;
        } else {
            if (inMethod) {
                currentChunkLines.push(line);
            }
        }
    }
    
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

    return {
        objectHeader,
        globalVars,
        chunks,
        objectInfo,
        flowFields,
        tableFields,
        pageFields,
        calcFieldsUsage,
        rawContent: content
    };
}

/**
 * Context Stitching: Adds Header + Vars to the code chunk
 */
export function enrichChunk(chunk: ALChunk, header: string, vars: string): string {
    return `// Context: ${header}\n${vars}\n\n// Logic:\n${chunk.code}`;
}

/**
 * Generate a searchable text representation of all table fields
 */
export function formatTableFieldsForIndex(objectName: string, fields: TableField[]): string {
    const lines = [`TABLE FIELDS: ${objectName}`, `Total Fields: ${fields.length}`, ''];
    
    for (const field of fields) {
        let fieldLine = `Field ${field.id}: "${field.name}" (${field.dataType})`;
        if (field.fieldClass && field.fieldClass !== 'Normal') {
            fieldLine += ` [${field.fieldClass}]`;
        }
        if (field.calcFormula) {
            fieldLine += `\n  CalcFormula: ${field.calcFormula}`;
        }
        if (field.tableRelation) {
            fieldLine += `\n  TableRelation: ${field.tableRelation}`;
        }
        lines.push(fieldLine);
    }
    
    return lines.join('\n');
}

/**
 * Generate a searchable text representation of page fields
 */
export function formatPageFieldsForIndex(objectName: string, fields: PageField[]): string {
    const lines = [`PAGE/API FIELDS: ${objectName}`, `Total Fields: ${fields.length}`, ''];
    
    for (const field of fields) {
        lines.push(`- "${field.sourceExpr}"${field.caption ? ` (API Name: ${field.caption})` : ''}`);
    }
    
    return lines.join('\n');
}

/**
 * Analyze page for missing CalcFields declarations
 */
export function analyzeMissingCalcFields(
    pageFields: PageField[], 
    tableFields: TableField[],
    calcFieldsUsage: CalcFieldsUsage[]
): string[] {
    const flowFieldNames = new Set(
        tableFields
            .filter(f => f.fieldClass === 'FlowField')
            .map(f => f.name.toLowerCase())
    );
    
    const calledFields = new Set(
        calcFieldsUsage.flatMap(u => u.fields.map(f => f.toLowerCase()))
    );
    
    const missingCalcFields: string[] = [];
    
    for (const pf of pageFields) {
        const sourceExprLower = pf.sourceExpr.toLowerCase();
        if (flowFieldNames.has(sourceExprLower) && !calledFields.has(sourceExprLower)) {
            missingCalcFields.push(pf.sourceExpr);
        }
    }
    
    return missingCalcFields;
}
