/**
 * Schema + mapping for the `symbols-<customer>` Azure Search index.
 *
 * Companion to the chunk-based `customer-<customer>` index (see
 * CHUNK_INDEX_FIELDS in app/api/knowledge-base/service.ts). This index holds
 * deterministic symbols extracted by features/knowledge/lib/ingestion/al-symbols
 * and is queried by tool-based code-retrieval (find_symbol, find_references, …)
 * for anti-hallucination code generation.
 *
 * Differences vs the chunk index:
 *   - NO content_vector — symbols are structured, exact-match lookup wins.
 *   - Flat fields (no ComplexType) — Collection<String> for repeated structs.
 *   - Per-field obsolete + version metadata for BC-version-aware filtering.
 */

import { createHash } from "node:crypto";
import type { ALSymbol } from "@/features/knowledge/lib/ingestion/al-symbols";

export const SYMBOL_INDEX_FIELDS: any[] = [
    { name: "id", type: "Edm.String", key: true, filterable: true, retrievable: true },

    // Core identity
    { name: "symbol_name", type: "Edm.String", searchable: true, filterable: true, facetable: true, retrievable: true },
    { name: "symbol_type", type: "Edm.String", filterable: true, facetable: true, retrievable: true },
    { name: "signature", type: "Edm.String", searchable: true, retrievable: true },

    // Location
    { name: "file_path", type: "Edm.String", filterable: true, facetable: true, retrievable: true },
    { name: "line_start", type: "Edm.Int32", filterable: true, sortable: true, retrievable: true },
    { name: "line_end", type: "Edm.Int32", filterable: true, retrievable: true },

    // Object-level
    { name: "object_id", type: "Edm.Int32", filterable: true, retrievable: true },
    { name: "extends_object", type: "Edm.String", filterable: true, retrievable: true },

    // Parent (flattened)
    { name: "parent_type", type: "Edm.String", filterable: true, facetable: true, retrievable: true },
    { name: "parent_name", type: "Edm.String", filterable: true, facetable: true, retrievable: true },
    { name: "parent_id", type: "Edm.Int32", filterable: true, retrievable: true },

    // Procedure / event
    { name: "parameters", type: "Collection(Edm.String)", retrievable: true },
    { name: "return_type", type: "Edm.String", filterable: true, retrievable: true },
    { name: "access_modifier", type: "Edm.String", filterable: true, retrievable: true },
    { name: "event_kind", type: "Edm.String", filterable: true, retrievable: true },

    // Event subscriber target
    { name: "subscribes_object_type", type: "Edm.String", filterable: true, retrievable: true },
    { name: "subscribes_object_name", type: "Edm.String", filterable: true, retrievable: true },
    { name: "subscribes_event_name", type: "Edm.String", filterable: true, retrievable: true },

    // Field-specific
    { name: "field_id", type: "Edm.Int32", filterable: true, retrievable: true },
    { name: "data_type", type: "Edm.String", filterable: true, retrievable: true },
    { name: "field_class", type: "Edm.String", filterable: true, retrievable: true },
    { name: "calc_formula", type: "Edm.String", retrievable: true },
    { name: "table_relation", type: "Edm.String", retrievable: true },

    // Key-specific
    { name: "key_is_primary", type: "Edm.Boolean", filterable: true, retrievable: true },
    { name: "key_fields", type: "Collection(Edm.String)", filterable: true, retrievable: true },

    // Enum / dataitem
    { name: "enum_value_id", type: "Edm.Int32", filterable: true, retrievable: true },
    { name: "dataitem_source", type: "Edm.String", filterable: true, retrievable: true },

    // Obsolete (flattened)
    { name: "obsolete_state", type: "Edm.String", filterable: true, retrievable: true },
    { name: "obsolete_reason", type: "Edm.String", retrievable: true },
    { name: "obsolete_tag", type: "Edm.String", filterable: true, retrievable: true },

    // Version context
    { name: "bc_version", type: "Edm.String", filterable: true, facetable: true, retrievable: true },
    { name: "available_from", type: "Edm.String", filterable: true, retrievable: true },
    { name: "obsolete_from", type: "Edm.String", filterable: true, retrievable: true },

    // System
    { name: "indexed_at", type: "Edm.DateTimeOffset", filterable: true, sortable: true, retrievable: true },
];

/**
 * Map `customer-acme` → `symbols-acme`. Any name that already starts with
 * `symbols-` is returned unchanged. For anything else — e.g. the default
 * global index `bc-expert-index` or `nexus-patterns-global` — returns
 * `null` so callers can skip symbol-index provisioning / ingest entirely.
 * The symbols-<slug> pattern is a per-customer concept; a non-customer
 * ingest should not silently spawn a companion index it doesn't own.
 */
export function symbolsIndexNameFromCustomerIndex(customerIndex: string): string | null {
    if (customerIndex.startsWith("symbols-")) return customerIndex;
    if (customerIndex.startsWith("customer-")) {
        return "symbols-" + customerIndex.slice("customer-".length);
    }
    return null;
}

/**
 * Derive the name of the per-version BC Standard symbols index from a BC
 * version string such as "26.0" or "26.0.30643.34048". Azure Search index
 * names only allow lowercase letters, digits and dashes, so non-alnum chars
 * are collapsed to dashes (matching the sanitization in the ingest script).
 *
 * Returns null for empty/nullish input so callers can bypass the query.
 */
export function bcStandardIndexNameFromVersion(
    version: string | null | undefined,
): string | null {
    if (!version) return null;
    const suffix = version.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!suffix) return null;
    return `bc-standard-symbols-${suffix}`;
}

/**
 * Hash an ALSymbol.id into an Azure-Search-safe document key.
 *
 * Azure Search allows only [A-Za-z0-9_=\-] in keys. Our raw ids contain `/`,
 * `#`, `:` and potentially spaces (file paths, signatures), so we collapse
 * them to a deterministic SHA-1 hex digest. Uniqueness is preserved because
 * raw ids already encode filePath + line + type + name.
 */
export function hashSymbolId(rawId: string): string {
    return createHash("sha1").update(rawId).digest("hex");
}

/**
 * Convert an `ALSymbol` into the Azure-Search document shape defined above.
 * Optional fields are only emitted when present so we don't push empty strings
 * that would pollute facet/filter queries.
 */
export function symbolToSearchDoc(sym: ALSymbol): Record<string, any> {
    const doc: Record<string, any> = {
        id: hashSymbolId(sym.id),
        symbol_name: sym.name,
        symbol_type: sym.type,
        file_path: sym.filePath,
        line_start: sym.lineStart,
        line_end: sym.lineEnd,
        indexed_at: new Date().toISOString(),
    };

    if (sym.signature) doc.signature = sym.signature;
    if (sym.objectId !== undefined) doc.object_id = sym.objectId;
    if (sym.extendsObject) doc.extends_object = sym.extendsObject;

    if (sym.parent) {
        doc.parent_type = sym.parent.type;
        doc.parent_name = sym.parent.name;
        if (sym.parent.id !== undefined) doc.parent_id = sym.parent.id;
    }

    if (sym.parameters && sym.parameters.length > 0) {
        doc.parameters = sym.parameters.map(p =>
            `${p.byRef ? "var " : ""}${p.name}: ${p.type}`
        );
    }
    if (sym.returnType) doc.return_type = sym.returnType;
    if (sym.accessModifier) doc.access_modifier = sym.accessModifier;
    if (sym.eventKind) doc.event_kind = sym.eventKind;

    if (sym.subscribesTo) {
        if (sym.subscribesTo.objectType) doc.subscribes_object_type = sym.subscribesTo.objectType;
        if (sym.subscribesTo.objectName) doc.subscribes_object_name = sym.subscribesTo.objectName;
        if (sym.subscribesTo.eventName) doc.subscribes_event_name = sym.subscribesTo.eventName;
    }

    if (sym.fieldId !== undefined) doc.field_id = sym.fieldId;
    if (sym.dataType) doc.data_type = sym.dataType;
    if (sym.fieldClass) doc.field_class = sym.fieldClass;
    if (sym.calcFormula) doc.calc_formula = sym.calcFormula;
    if (sym.tableRelation) doc.table_relation = sym.tableRelation;

    if (sym.keyIsPrimary !== undefined) doc.key_is_primary = sym.keyIsPrimary;
    if (sym.keyFields && sym.keyFields.length > 0) doc.key_fields = sym.keyFields;

    if (sym.enumValueId !== undefined) doc.enum_value_id = sym.enumValueId;
    if (sym.dataitemSource) doc.dataitem_source = sym.dataitemSource;

    if (sym.obsolete) {
        if (sym.obsolete.state) doc.obsolete_state = sym.obsolete.state;
        if (sym.obsolete.reason) doc.obsolete_reason = sym.obsolete.reason;
        if (sym.obsolete.tag) doc.obsolete_tag = sym.obsolete.tag;
    }

    if (sym.bcVersion) doc.bc_version = sym.bcVersion;
    if (sym.availableFrom) doc.available_from = sym.availableFrom;
    if (sym.obsoleteFrom) doc.obsolete_from = sym.obsoleteFrom;

    return doc;
}
