/**
 * AL Symbol Extractor — deterministic symbol extraction for the Anti-Hallucination
 * code-index. Runs parallel to the existing chunk-oriented `al-parser.ts` (which
 * continues to produce embedding chunks for semantic RAG).
 *
 * Output: flat `ALSymbol[]` ready to be upserted into a per-customer
 * `symbols-<customer>` Azure Search index.
 *
 * Coverage (v1):
 *   - Object headers: codeunit, table, page, report, query, enum, interface,
 *     xmlport, permissionset, controladdin, profile, and their *extensions.
 *   - Procedures (local/internal/protected/public) with parsed signature.
 *   - Triggers (OnInsert / OnAction / OnOpenPage / …).
 *   - Events (IntegrationEvent / BusinessEvent) via attribute detection.
 *   - EventSubscribers (with target object + event name parsed from attribute).
 *   - Table fields (each as its own symbol) + primary/secondary keys.
 *   - Enum values.
 *   - Obsolete metadata (ObsoleteState / ObsoleteReason / ObsoleteTag).
 *   - Multi-object files.
 *
 * Skipped by design in v1: page fields, page actions, interface methods as
 * separate symbol type (indexed as `procedure`), report layout elements.
 */

export type SymbolType =
    | 'codeunit'
    | 'table'
    | 'tableextension'
    | 'page'
    | 'pageextension'
    | 'report'
    | 'reportextension'
    | 'query'
    | 'enum'
    | 'enumextension'
    | 'interface'
    | 'xmlport'
    | 'permissionset'
    | 'permissionsetextension'
    | 'controladdin'
    | 'profile'
    | 'profileextension'
    | 'pagecustomization'
    | 'entitlement'
    | 'dotnet'
    | 'procedure'
    | 'trigger'
    | 'event'
    | 'eventsubscriber'
    | 'field'
    | 'fieldmodification'
    | 'key'
    | 'enumvalue'
    | 'interfacemethod'
    | 'action'
    | 'dataitem';

const OBJECT_TYPES = new Set<SymbolType>([
    'codeunit', 'table', 'tableextension', 'page', 'pageextension',
    'report', 'reportextension', 'query', 'enum', 'enumextension',
    'interface', 'xmlport', 'permissionset', 'permissionsetextension',
    'controladdin', 'profile', 'profileextension', 'pagecustomization',
    'entitlement', 'dotnet',
]);

export interface ALParameter {
    name: string;
    byRef: boolean;
    type: string;
}

export interface ParentRef {
    type: SymbolType;
    id?: number;
    name: string;
}

export interface ObsoleteInfo {
    state?: 'Pending' | 'Removed';
    reason?: string;
    tag?: string;
}

export interface ALSymbol {
    /** Stable, deterministic id: `${filePath}#${lineStart}:${type}:${name}` */
    id: string;

    name: string;
    type: SymbolType;
    filePath: string;
    lineStart: number;
    lineEnd: number;

    /** Normalized single-line signature (procedure/event/field/key). */
    signature?: string;

    /** Object-level: the numeric id of the object (table 18, codeunit 80, …). */
    objectId?: number;
    /** For *extension: name of the extended object. */
    extendsObject?: string;

    /** For members (procedure/trigger/event/field/key/enumvalue): containing object. */
    parent?: ParentRef;

    /** Procedure / event. */
    parameters?: ALParameter[];
    returnType?: string;
    accessModifier?: 'public' | 'local' | 'internal' | 'protected';

    /** Event publisher attribute data. */
    eventKind?: 'integration' | 'business';

    /** EventSubscriber attribute target. */
    subscribesTo?: {
        objectType: string;
        objectName?: string;
        eventName?: string;
    };

    /** Table field. */
    fieldId?: number;
    dataType?: string;
    fieldClass?: 'Normal' | 'FlowField' | 'FlowFilter';
    calcFormula?: string;
    tableRelation?: string;

    /** Table key. */
    keyIsPrimary?: boolean;
    keyFields?: string[];

    /** Enum value. */
    enumValueId?: number;

    /** Report dataitem: source table name. */
    dataitemSource?: string;

    /** Obsolete. */
    obsolete?: ObsoleteInfo;

    /** Version context set by caller (BC Standard ingest). */
    bcVersion?: string;
    availableFrom?: string;
    obsoleteFrom?: string;
}

export interface ExtractOptions {
    /** Target BC version for version-aware filtering (e.g. "24.3"). */
    bcVersion?: string;
    /** Override: mark all symbols with `availableFrom` (e.g. for nightly BC ingest). */
    availableFrom?: string;
}

/* -------------------------------------------------------------------------- */
/* Public entry                                                                */
/* -------------------------------------------------------------------------- */

export function extractSymbols(
    content: string,
    filePath: string,
    opts: ExtractOptions = {}
): ALSymbol[] {
    const sanitized = sanitize(content);
    const sanitizedLines = sanitized.split('\n');
    const origLines = content.split('\n');
    const objects = findObjects(sanitizedLines);
    const symbols: ALSymbol[] = [];

    for (const obj of objects) {
        const headerSymbol = buildObjectSymbol(obj, filePath, opts);
        if (headerSymbol) symbols.push(headerSymbol);

        const sanBody = sanitizedLines.slice(obj.bodyStartLine - 1, obj.bodyEndLine);
        const origBody = origLines.slice(obj.bodyStartLine - 1, obj.bodyEndLine);

        const parentRef: ParentRef = {
            type: obj.type,
            id: obj.id,
            name: obj.name,
        };

        const memberSymbols = extractMembers(
            sanBody,
            origBody,
            obj.bodyStartLine,
            parentRef,
            obj.type,
            filePath,
            opts
        );
        symbols.push(...memberSymbols);
    }

    return symbols;
}

/* -------------------------------------------------------------------------- */
/* Sanitize: strip comments + single-quoted strings (preserve line numbers)    */
/* -------------------------------------------------------------------------- */

function sanitize(content: string): string {
    let out = '';
    let i = 0;
    const n = content.length;
    let inLineComment = false;
    let inBlockComment = false;
    let inString = false;       // single-quoted string literal
    let inDoubleQuoted = false; // double-quoted identifier (e.g. "Sales Header")

    while (i < n) {
        const c = content[i];
        const next = i + 1 < n ? content[i + 1] : '';

        if (inLineComment) {
            if (c === '\n') {
                inLineComment = false;
                out += c;
            } else {
                out += ' ';
            }
            i++;
            continue;
        }
        if (inBlockComment) {
            if (c === '*' && next === '/') {
                inBlockComment = false;
                out += '  ';
                i += 2;
                continue;
            }
            out += c === '\n' ? '\n' : ' ';
            i++;
            continue;
        }
        if (inDoubleQuoted) {
            // Identifiers pass through verbatim; a closing `"` ends the identifier.
            if (c === '"') {
                inDoubleQuoted = false;
                out += '"';
                i++;
                continue;
            }
            out += c;
            i++;
            continue;
        }
        if (inString) {
            if (c === "'") {
                if (next === "'") {
                    out += "  ";
                    i += 2;
                    continue;
                }
                inString = false;
                out += "'";
                i++;
                continue;
            }
            out += c === '\n' ? '\n' : ' ';
            i++;
            continue;
        }

        if (c === '/' && next === '/') {
            inLineComment = true;
            out += '  ';
            i += 2;
            continue;
        }
        if (c === '/' && next === '*') {
            inBlockComment = true;
            out += '  ';
            i += 2;
            continue;
        }
        if (c === '"') {
            inDoubleQuoted = true;
            out += '"';
            i++;
            continue;
        }
        if (c === "'") {
            inString = true;
            out += "'";
            i++;
            continue;
        }

        out += c;
        i++;
    }
    return out;
}

/* -------------------------------------------------------------------------- */
/* Object boundaries                                                           */
/* -------------------------------------------------------------------------- */

interface ObjectBoundary {
    type: SymbolType;
    id?: number;
    name: string;
    extendsObject?: string;
    headerLine: number;
    /** First line inside the object body (line after the `{`). */
    bodyStartLine: number;
    /** Last line of the object body (line with the matching `}`). */
    bodyEndLine: number;
    /** Line containing the attribute-block (obsolete etc.) directly before header. */
    preHeaderAttrStartLine?: number;
}

const HEADER_PATTERN =
    /^\s*(codeunit|tableextension|pageextension|reportextension|enumextension|permissionsetextension|profileextension|pagecustomization|table|page|report|query|enum|interface|xmlport|permissionset|controladdin|profile|entitlement|dotnet)\b([^\{\n]*)/i;

function findObjects(lines: string[]): ObjectBoundary[] {
    const objects: ObjectBoundary[] = [];

    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(HEADER_PATTERN);
        if (!m) continue;
        const typeRaw = m[1].toLowerCase() as SymbolType;
        if (!OBJECT_TYPES.has(typeRaw)) continue;

        // Collect header text across lines until we hit the opening `{`.
        let headerText = m[0];
        let openBraceLine = -1;
        let openBraceOffsetInLine = -1;
        if (lines[i].includes('{')) {
            openBraceLine = i;
            openBraceOffsetInLine = lines[i].indexOf('{');
        } else {
            for (let j = i + 1; j < lines.length; j++) {
                headerText += ' ' + lines[j];
                if (lines[j].includes('{')) {
                    openBraceLine = j;
                    openBraceOffsetInLine = lines[j].indexOf('{');
                    break;
                }
            }
        }
        if (openBraceLine === -1) continue;

        const parsed = parseObjectHeader(headerText, typeRaw);
        if (!parsed) continue;

        // Walk forward from the `{` to find the matching `}` via brace depth.
        const endLine = findMatchingBrace(lines, openBraceLine, openBraceOffsetInLine);
        if (endLine === -1) continue;

        objects.push({
            type: typeRaw,
            id: parsed.id,
            name: parsed.name,
            extendsObject: parsed.extendsObject,
            headerLine: i + 1,
            bodyStartLine: openBraceLine + 2, // first line after `{`
            bodyEndLine: endLine + 1,         // line with matching `}` (1-based)
        });

        i = endLine; // skip to end of object body
    }

    return objects;
}

function parseObjectHeader(
    headerText: string,
    type: SymbolType
): { id?: number; name: string; extendsObject?: string } | null {
    // Patterns we need to handle:
    //   codeunit 50100 "My Codeunit"
    //   table 18 Customer
    //   tableextension 70000 "Sales Header Ext" extends "Sales Header"
    //   interface "ISalesPoster"
    //   profile MyProfile
    const normalized = headerText.replace(/\s+/g, ' ').trim();
    // `pagecustomization` uses `customizes` instead of `extends`.
    const rel = '(?:extends|customizes)';
    const withIdRegex =
        new RegExp(`^${type}\\s+(\\d+)\\s+"([^"]+)"(?:\\s+${rel}\\s+"([^"]+)")?`, 'i');
    const withIdUnquotedRegex =
        new RegExp(`^${type}\\s+(\\d+)\\s+([A-Za-z_][A-Za-z0-9_]*)(?:\\s+${rel}\\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*)))?`, 'i');
    const noIdRegex =
        new RegExp(`^${type}\\s+"([^"]+)"(?:\\s+${rel}\\s+"([^"]+)")?`, 'i');
    const noIdUnquotedRegex =
        new RegExp(`^${type}\\s+([A-Za-z_][A-Za-z0-9_]*)(?:\\s+${rel}\\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*)))?`, 'i');

    // `dotnet` has no name at all: `dotnet { assembly(...) { ... } }`
    if (type === 'dotnet') {
        return { name: 'dotnet' };
    }

    let m = normalized.match(withIdRegex);
    if (m) return { id: parseInt(m[1], 10), name: m[2], extendsObject: m[3] };

    m = normalized.match(withIdUnquotedRegex);
    if (m) return { id: parseInt(m[1], 10), name: m[2], extendsObject: m[3] || m[4] };

    m = normalized.match(noIdRegex);
    if (m) return { name: m[1], extendsObject: m[2] };

    m = normalized.match(noIdUnquotedRegex);
    if (m) return { name: m[1], extendsObject: m[2] || m[3] };

    return null;
}

function findMatchingBrace(lines: string[], startLine: number, startOffset: number): number {
    let depth = 0;
    for (let i = startLine; i < lines.length; i++) {
        const line = lines[i];
        const fromOffset = i === startLine ? startOffset : 0;
        for (let k = fromOffset; k < line.length; k++) {
            const c = line[k];
            if (c === '{') depth++;
            else if (c === '}') {
                depth--;
                if (depth === 0) return i;
            }
        }
    }
    return -1;
}

/* -------------------------------------------------------------------------- */
/* Object-level symbol                                                         */
/* -------------------------------------------------------------------------- */

function buildObjectSymbol(
    obj: ObjectBoundary,
    filePath: string,
    opts: ExtractOptions
): ALSymbol {
    const signatureParts: string[] = [obj.type];
    if (obj.id !== undefined) signatureParts.push(String(obj.id));
    signatureParts.push(obj.name.includes(' ') ? `"${obj.name}"` : obj.name);
    if (obj.extendsObject) {
        signatureParts.push('extends');
        signatureParts.push(
            obj.extendsObject.includes(' ') ? `"${obj.extendsObject}"` : obj.extendsObject
        );
    }

    return withDefaults(
        {
            id: makeSymbolId(filePath, obj.headerLine, obj.type, obj.name),
            name: obj.name,
            type: obj.type,
            filePath,
            lineStart: obj.headerLine,
            lineEnd: obj.bodyEndLine,
            signature: signatureParts.join(' '),
            objectId: obj.id,
            extendsObject: obj.extendsObject,
        },
        opts
    );
}

/* -------------------------------------------------------------------------- */
/* Member extraction                                                           */
/* -------------------------------------------------------------------------- */

function extractMembers(
    sanLines: string[],
    origLines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    objectType: SymbolType,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];

    // 1. Procedures + Triggers + Events (with attribute awareness, begin/end-stack).
    out.push(
        ...extractProceduresAndTriggers(
            sanLines, origLines, bodyStartLine, parent, objectType, filePath, opts
        )
    );

    // 2. Table fields + keys + field modifications.
    if (objectType === 'table' || objectType === 'tableextension') {
        out.push(
            ...extractTableFields(sanLines, origLines, bodyStartLine, parent, filePath, opts)
        );
        out.push(...extractTableKeys(sanLines, bodyStartLine, parent, filePath, opts));
    }
    if (objectType === 'tableextension') {
        out.push(
            ...extractFieldModifications(sanLines, origLines, bodyStartLine, parent, filePath, opts)
        );
    }

    // 3. Enum values.
    if (objectType === 'enum' || objectType === 'enumextension') {
        out.push(...extractEnumValues(sanLines, bodyStartLine, parent, filePath, opts));
    }

    // 4. Page actions.
    if (objectType === 'page' || objectType === 'pageextension') {
        out.push(...extractPageActions(sanLines, bodyStartLine, parent, filePath, opts));
    }

    // 5. Report dataitems.
    if (objectType === 'report' || objectType === 'reportextension') {
        out.push(...extractReportDataitems(sanLines, bodyStartLine, parent, filePath, opts));
    }

    return out;
}

/* ---------------- procedures / triggers / events -------------------------- */

const PROCEDURE_PATTERN =
    /^\s*(local\s+|internal\s+|protected\s+)?procedure\s+("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*\(/i;
const TRIGGER_PATTERN = /^\s*trigger\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/i;
const ATTRIBUTE_PATTERN = /^\s*\[([^\]]+)\]\s*$/;

interface CollectedAttrs {
    startLine: number;
    raw: string[];
}

function extractProceduresAndTriggers(
    lines: string[],
    origLines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    objectType: SymbolType,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];

    // Pre-index attribute blocks so we can look back from a procedure line.
    // Attribute text is read from ORIGINAL lines so we keep string literals intact.
    const pendingAttrs: Map<number, CollectedAttrs> = new Map();
    {
        let current: CollectedAttrs | null = null;
        for (let i = 0; i < lines.length; i++) {
            const attrMatch = lines[i].match(ATTRIBUTE_PATTERN);
            if (attrMatch) {
                const origMatch = origLines[i]?.match(ATTRIBUTE_PATTERN);
                if (!current) current = { startLine: i, raw: [] };
                current.raw.push((origMatch?.[1] ?? attrMatch[1]).trim());
                continue;
            }
            if (lines[i].trim() === '') continue;
            if (current) {
                pendingAttrs.set(i, current);
                current = null;
            }
        }
    }

    for (let i = 0; i < lines.length; i++) {
        const procMatch = lines[i].match(PROCEDURE_PATTERN);
        const trigMatch = lines[i].match(TRIGGER_PATTERN);
        if (!procMatch && !trigMatch) continue;

        // Assemble signature across possibly multi-line header.
        const sigLines: string[] = [lines[i]];
        let endSigLine = i;
        let parenDepth = countParen(lines[i]);
        const sawOpen = lines[i].includes('(');
        while (sawOpen && parenDepth > 0 && endSigLine + 1 < lines.length) {
            endSigLine++;
            sigLines.push(lines[endSigLine]);
            parenDepth += countParen(lines[endSigLine]);
        }
        // After closing ')', pull in optional `: ReturnType` tail if it lives on
        // its own line.
        if (endSigLine + 1 < lines.length) {
            const tail = lines[endSigLine + 1].trim();
            if (tail.startsWith(':') && sigLines.join(' ').match(/\)\s*$/)) {
                sigLines.push(lines[endSigLine + 1]);
                endSigLine++;
            }
        }

        const rawSig = sigLines.join(' ').replace(/\s+/g, ' ').trim();
        const attrs = pendingAttrs.get(i);
        const parsed = parseProcedureSignature(rawSig);

        const symStartLine = bodyStartLine + (attrs ? attrs.startLine : i);

        let symType: SymbolType = trigMatch ? 'trigger' : 'procedure';
        let eventKind: 'integration' | 'business' | undefined;
        let subscribesTo: ALSymbol['subscribesTo'];

        if (attrs) {
            for (const raw of attrs.raw) {
                if (/^IntegrationEvent\s*\(/i.test(raw)) {
                    symType = 'event';
                    eventKind = 'integration';
                } else if (/^BusinessEvent\s*\(/i.test(raw)) {
                    symType = 'event';
                    eventKind = 'business';
                } else if (/^EventSubscriber\s*\(/i.test(raw)) {
                    symType = 'eventsubscriber';
                    subscribesTo = parseEventSubscriberAttr(raw);
                }
            }
        }

        // Interface methods have no body — rewrite type after attribute logic so
        // event-attributed interface methods keep their event type (unusual).
        if (objectType === 'interface' && symType === 'procedure') {
            symType = 'interfacemethod';
        }

        // Determine body end.
        let bodyEndIdx = endSigLine;
        if (symType !== 'interfacemethod') {
            const found = findBeginEndBlockEnd(lines, endSigLine);
            if (found >= 0) bodyEndIdx = found;
        }

        const name = trigMatch ? trigMatch[1] : parsed?.name || 'unknown';

        out.push(
            withDefaults(
                {
                    id: `${filePath}#${symStartLine}:${symType}:${name}`,
                    name,
                    type: symType,
                    filePath,
                    lineStart: symStartLine,
                    lineEnd: bodyStartLine + bodyEndIdx,
                    signature: buildSignature(symType, name, parsed),
                    parent,
                    accessModifier: parsed?.accessModifier,
                    parameters: parsed?.parameters,
                    returnType: parsed?.returnType,
                    eventKind,
                    subscribesTo,
                },
                opts
            )
        );

        i = bodyEndIdx;
    }

    return out;
}

/**
 * Walk lines from `startLineIdx` (inclusive, typically the procedure header line)
 * and find the matching top-level `end;` via a begin/case vs end stack.
 * Signature lines before `begin` contribute no tokens (they are scanned too, but
 * `begin`/`case`/`end` don't appear in a parameter list in real AL code).
 * Returns -1 if no matching end could be located.
 */
function findBeginEndBlockEnd(lines: string[], startLineIdx: number): number {
    let depth = 0;
    let seenBegin = false;
    for (let i = startLineIdx; i < lines.length; i++) {
        const tokens = lines[i].match(/\b(begin|case|end)\b/gi);
        if (!tokens) continue;
        for (const t of tokens) {
            const tl = t.toLowerCase();
            if (tl === 'begin' || tl === 'case') {
                depth++;
                seenBegin = true;
            } else {
                depth--;
                if (seenBegin && depth <= 0) return i;
            }
        }
    }
    return -1;
}

function countParen(line: string): number {
    let d = 0;
    for (const c of line) {
        if (c === '(') d++;
        else if (c === ')') d--;
    }
    return d;
}

interface ParsedSig {
    name: string;
    parameters: ALParameter[];
    returnType?: string;
    accessModifier: 'public' | 'local' | 'internal' | 'protected';
}

function parseProcedureSignature(raw: string): ParsedSig | null {
    const m = raw.match(
        /^\s*(local\s+|internal\s+|protected\s+)?procedure\s+("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*?)\)\s*(?::\s*(.+?))?\s*;?\s*$/i
    );
    if (!m) return null;
    const access = (m[1] || '').trim().toLowerCase() as
        | 'local'
        | 'internal'
        | 'protected'
        | '';
    const name = m[2].replace(/^"|"$/g, '');
    const paramsRaw = m[3];
    const returnType = m[4]?.trim();

    const parameters = parseParameters(paramsRaw);
    return {
        name,
        parameters,
        returnType,
        accessModifier: access || 'public',
    };
}

function parseParameters(raw: string): ALParameter[] {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    // AL parameters are semicolon-separated: `var X: T1; Y: T2; Z: array[10] of Integer`.
    // Naive split on `;` ignores brackets — acceptable because AL doesn't nest `;` inside `[]`.
    const parts = trimmed.split(';').map(p => p.trim()).filter(Boolean);
    const out: ALParameter[] = [];
    for (const p of parts) {
        const m = p.match(/^\s*(var\s+)?("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/i);
        if (!m) continue;
        out.push({
            byRef: !!m[1],
            name: m[2].replace(/^"|"$/g, ''),
            type: m[3].trim(),
        });
    }
    return out;
}

function buildSignature(
    type: SymbolType,
    name: string,
    parsed: ParsedSig | null
): string {
    if (!parsed) return `${type} ${name}`;
    const modifier = parsed.accessModifier === 'public' ? '' : parsed.accessModifier + ' ';
    const params = parsed.parameters
        .map(p => `${p.byRef ? 'var ' : ''}${p.name}: ${p.type}`)
        .join('; ');
    const ret = parsed.returnType ? `: ${parsed.returnType}` : '';
    const kw = type === 'trigger' ? 'trigger' : 'procedure';
    return `${modifier}${kw} ${name}(${params})${ret}`.trim();
}

function parseEventSubscriberAttr(raw: string): ALSymbol['subscribesTo'] {
    // EventSubscriber(ObjectType::Codeunit, Codeunit::"Sales-Post", 'OnBeforePost', '', false, false)
    const m = raw.match(
        /^EventSubscriber\s*\(\s*ObjectType::([A-Za-z]+)\s*,\s*([A-Za-z]+)::("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)\s*,\s*'([^']*)'/i
    );
    if (!m) return undefined;
    return {
        objectType: m[1],
        objectName: m[3].replace(/^"|"$/g, ''),
        eventName: m[4],
    };
}

/* ---------------- table fields -------------------------------------------- */

function extractTableFields(
    lines: string[],
    origLines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];
    // Find `fields { ... }` block first.
    const fieldsBlock = findNamedBlock(lines, /^\s*fields\s*$/i);
    if (!fieldsBlock) return out;
    const block = lines.slice(fieldsBlock.startLine + 1, fieldsBlock.endLine);
    const origBlock = origLines.slice(fieldsBlock.startLine + 1, fieldsBlock.endLine);
    const blockOffset = fieldsBlock.startLine + 1;

    for (let i = 0; i < block.length; i++) {
        const m = block[i].match(
            /^\s*field\s*\(\s*(\d+)\s*;\s*("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*;\s*([^)]+?)\s*\)/i
        );
        if (!m) continue;
        const fieldLineStart = i;
        // Find matching `{` then matching `}`.
        let braceStart = -1;
        for (let k = i; k < block.length; k++) {
            if (block[k].includes('{')) {
                braceStart = k;
                break;
            }
        }
        if (braceStart === -1) continue;
        const fieldEnd = findMatchingBrace(block, braceStart, block[braceStart].indexOf('{'));
        if (fieldEnd === -1) continue;

        // Structural scan uses sanitized block; string-content scan uses original.
        const sanFieldBody = block.slice(braceStart + 1, fieldEnd).join('\n');
        const origFieldBody = origBlock.slice(braceStart + 1, fieldEnd).join('\n');
        const fieldId = parseInt(m[1], 10);
        const fieldName = m[2].replace(/^"|"$/g, '');
        const dataType = m[3].trim();

        const fieldClassMatch = sanFieldBody.match(/FieldClass\s*=\s*(Normal|FlowField|FlowFilter)/i);
        const calcFormulaMatch = origFieldBody.match(/CalcFormula\s*=\s*([^;]+);/i);
        const tableRelationMatch = origFieldBody.match(/TableRelation\s*=\s*([^;]+);/i);
        const obsolete = extractObsolete(origFieldBody);

        const symStart = bodyStartLine + blockOffset + fieldLineStart;
        const symEnd = bodyStartLine + blockOffset + fieldEnd;

        out.push(
            withDefaults(
                {
                    id: `${filePath}#${symStart}:field:${parent.name}.${fieldName}`,
                    name: fieldName,
                    type: 'field',
                    filePath,
                    lineStart: symStart,
                    lineEnd: symEnd,
                    signature: `field(${fieldId}; "${fieldName}"; ${dataType})`,
                    parent,
                    fieldId,
                    dataType,
                    fieldClass: (fieldClassMatch?.[1] as ALSymbol['fieldClass']) ||
                        (calcFormulaMatch ? 'FlowField' : undefined),
                    calcFormula: calcFormulaMatch?.[1].trim(),
                    tableRelation: tableRelationMatch?.[1].trim(),
                    obsolete: obsolete || undefined,
                },
                opts
            )
        );

        i = fieldEnd;
    }
    return out;
}

function extractTableKeys(
    lines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];
    const keysBlock = findNamedBlock(lines, /^\s*keys\s*$/i);
    if (!keysBlock) return out;
    const block = lines.slice(keysBlock.startLine + 1, keysBlock.endLine);
    const blockOffset = keysBlock.startLine + 1;

    let isFirst = true;
    for (let i = 0; i < block.length; i++) {
        const m = block[i].match(
            /^\s*key\s*\(\s*("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*;\s*([^)]+?)\s*\)/i
        );
        if (!m) continue;
        const keyName = m[1].replace(/^"|"$/g, '');
        const keyFields = m[2]
            .split(',')
            .map(s => s.trim().replace(/^"|"$/g, ''))
            .filter(Boolean);
        const symStart = bodyStartLine + blockOffset + i;

        out.push(
            withDefaults(
                {
                    id: `${filePath}#${symStart}:key:${parent.name}.${keyName}`,
                    name: keyName,
                    type: 'key',
                    filePath,
                    lineStart: symStart,
                    lineEnd: symStart,
                    signature: `key(${keyName}; ${keyFields.join(', ')})`,
                    parent,
                    keyIsPrimary: isFirst,
                    keyFields,
                },
                opts
            )
        );
        isFirst = false;
    }
    return out;
}

/* ---------------- tableextension modify() blocks -------------------------- */

function extractFieldModifications(
    lines: string[],
    origLines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];
    const fieldsBlock = findNamedBlock(lines, /^\s*fields\s*$/i);
    if (!fieldsBlock) return out;
    const block = lines.slice(fieldsBlock.startLine + 1, fieldsBlock.endLine);
    const origBlock = origLines.slice(fieldsBlock.startLine + 1, fieldsBlock.endLine);
    const blockOffset = fieldsBlock.startLine + 1;

    for (let i = 0; i < block.length; i++) {
        const m = block[i].match(
            /^\s*modify\s*\(\s*("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*\)/i
        );
        if (!m) continue;
        const fieldName = m[1].replace(/^"|"$/g, '');
        let braceStart = -1;
        for (let k = i; k < block.length && k < i + 4; k++) {
            if (block[k].includes('{')) {
                braceStart = k;
                break;
            }
        }
        if (braceStart === -1) continue;
        const modEnd = findMatchingBrace(block, braceStart, block[braceStart].indexOf('{'));
        if (modEnd === -1) continue;

        const origModBody = origBlock.slice(braceStart + 1, modEnd).join('\n');
        const symStart = bodyStartLine + blockOffset + i;
        const symEnd = bodyStartLine + blockOffset + modEnd;

        out.push(
            withDefaults(
                {
                    id: `${filePath}#${symStart}:fieldmodification:${parent.name}.${fieldName}`,
                    name: fieldName,
                    type: 'fieldmodification',
                    filePath,
                    lineStart: symStart,
                    lineEnd: symEnd,
                    signature: `modify("${fieldName}")`,
                    parent,
                    obsolete: extractObsolete(origModBody) || undefined,
                },
                opts
            )
        );

        i = modEnd;
    }
    return out;
}

/* ---------------- page actions -------------------------------------------- */

function extractPageActions(
    lines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];
    const actionsBlock = findNamedBlock(lines, /^\s*actions\s*$/i);
    if (!actionsBlock) return out;
    const block = lines.slice(actionsBlock.startLine + 1, actionsBlock.endLine);
    const blockOffset = actionsBlock.startLine + 1;

    for (let i = 0; i < block.length; i++) {
        const m = block[i].match(
            /^\s*action\s*\(\s*("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*\)/i
        );
        if (!m) continue;
        const actionName = m[1].replace(/^"|"$/g, '');
        let braceStart = -1;
        for (let k = i; k < block.length && k < i + 4; k++) {
            if (block[k].includes('{')) {
                braceStart = k;
                break;
            }
        }
        let actEnd = i;
        if (braceStart !== -1) {
            const resolved = findMatchingBrace(block, braceStart, block[braceStart].indexOf('{'));
            if (resolved !== -1) actEnd = resolved;
        }
        const symStart = bodyStartLine + blockOffset + i;
        const symEnd = bodyStartLine + blockOffset + actEnd;

        out.push(
            withDefaults(
                {
                    id: `${filePath}#${symStart}:action:${parent.name}.${actionName}`,
                    name: actionName,
                    type: 'action',
                    filePath,
                    lineStart: symStart,
                    lineEnd: symEnd,
                    signature: `action("${actionName}")`,
                    parent,
                },
                opts
            )
        );
    }
    return out;
}

/* ---------------- report dataitems ---------------------------------------- */

function extractReportDataitems(
    lines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];
    const datasetBlock = findNamedBlock(lines, /^\s*dataset\s*$/i);
    if (!datasetBlock) return out;
    const block = lines.slice(datasetBlock.startLine + 1, datasetBlock.endLine);
    const blockOffset = datasetBlock.startLine + 1;

    for (let i = 0; i < block.length; i++) {
        const m = block[i].match(
            /^\s*dataitem\s*\(\s*("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*;\s*("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*\)/i
        );
        if (!m) continue;
        const name = m[1].replace(/^"|"$/g, '');
        const source = m[2].replace(/^"|"$/g, '');
        let braceStart = -1;
        for (let k = i; k < block.length && k < i + 4; k++) {
            if (block[k].includes('{')) {
                braceStart = k;
                break;
            }
        }
        let itemEnd = i;
        if (braceStart !== -1) {
            const resolved = findMatchingBrace(block, braceStart, block[braceStart].indexOf('{'));
            if (resolved !== -1) itemEnd = resolved;
        }
        const symStart = bodyStartLine + blockOffset + i;
        const symEnd = bodyStartLine + blockOffset + itemEnd;

        out.push(
            withDefaults(
                {
                    id: `${filePath}#${symStart}:dataitem:${parent.name}.${name}`,
                    name,
                    type: 'dataitem',
                    filePath,
                    lineStart: symStart,
                    lineEnd: symEnd,
                    signature: `dataitem(${name}; ${source})`,
                    parent,
                    dataitemSource: source,
                },
                opts
            )
        );
    }
    return out;
}

/* ---------------- enum values --------------------------------------------- */

function extractEnumValues(
    lines: string[],
    bodyStartLine: number,
    parent: ParentRef,
    filePath: string,
    opts: ExtractOptions
): ALSymbol[] {
    const out: ALSymbol[] = [];
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(
            /^\s*value\s*\(\s*(\d+)\s*;\s*("(?:[^"]+)"|[A-Za-z_][A-Za-z0-9_]*)\s*\)/i
        );
        if (!m) continue;
        const id = parseInt(m[1], 10);
        const name = m[2].replace(/^"|"$/g, '');
        const symStart = bodyStartLine + i;

        out.push(
            withDefaults(
                {
                    id: `${filePath}#${symStart}:enumvalue:${parent.name}.${name}`,
                    name,
                    type: 'enumvalue',
                    filePath,
                    lineStart: symStart,
                    lineEnd: symStart,
                    signature: `value(${id}; "${name}")`,
                    parent,
                    enumValueId: id,
                },
                opts
            )
        );
    }
    return out;
}

/* ---------------- helpers ------------------------------------------------- */

function findNamedBlock(
    lines: string[],
    headerRegex: RegExp
): { startLine: number; endLine: number } | null {
    for (let i = 0; i < lines.length; i++) {
        if (headerRegex.test(lines[i])) {
            // find next `{`
            let braceStart = -1;
            for (let k = i; k < lines.length && k < i + 4; k++) {
                if (lines[k].includes('{')) {
                    braceStart = k;
                    break;
                }
            }
            if (braceStart === -1) continue;
            const end = findMatchingBrace(lines, braceStart, lines[braceStart].indexOf('{'));
            if (end === -1) continue;
            return { startLine: braceStart, endLine: end };
        }
    }
    return null;
}

function extractObsolete(body: string): ObsoleteInfo | null {
    const stateM = body.match(/ObsoleteState\s*=\s*(Pending|Removed)/i);
    const reasonM = body.match(/ObsoleteReason\s*=\s*'([^']*)'/i);
    const tagM = body.match(/ObsoleteTag\s*=\s*'([^']*)'/i);
    if (!stateM && !reasonM && !tagM) return null;
    return {
        state: stateM?.[1] as ObsoleteInfo['state'],
        reason: reasonM?.[1],
        tag: tagM?.[1],
    };
}

function makeSymbolId(
    filePath: string,
    lineStart: number,
    type: SymbolType,
    name: string
): string {
    return `${filePath}#${lineStart}:${type}:${name}`;
}

function withDefaults(sym: ALSymbol, opts: ExtractOptions): ALSymbol {
    if (opts.bcVersion && sym.bcVersion === undefined) sym.bcVersion = opts.bcVersion;
    if (opts.availableFrom && sym.availableFrom === undefined)
        sym.availableFrom = opts.availableFrom;
    return sym;
}
