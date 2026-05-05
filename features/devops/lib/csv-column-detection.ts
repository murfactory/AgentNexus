import type { ColumnMapping } from "./csv-test-case-parser";
import type { CanonicalField } from "./test-case-types";

/**
 * Per-canonical-field synonym list. Match is case-insensitive and ignores
 * non-alphanumeric characters (so "Step No." matches "step_no" and "stepno").
 * Order within a list is priority — first match wins.
 */
const SYNONYMS: Record<CanonicalField, string[]> = {
    testCaseId: ["testcaseid", "tcid", "tcnr", "id", "caseid", "tcnumber"],
    title: ["title", "name", "testcasetitle", "testname", "scenario"],
    area: ["area", "fachbereich", "domain", "module"],
    process: ["process", "prozess", "subprocess", "subprozess"],
    preconditions: ["preconditions", "vorbedingungen", "precondition", "voraussetzungen", "setup"],
    outcome: ["expectedoutcome", "outcome", "gesamterwartet", "endergebnis"],
    source: ["source", "quelle", "origin", "reference"],
    stepNo: ["stepno", "stepnumber", "step", "schritt", "schrittnr", "nr", "sequence"],
    action: ["actionbusinesscentral", "action", "aktion", "do", "userdoes", "handlung"],
    expected: ["expectedresult", "expected", "erwartetesergebnis", "erwartet", "result", "ergebnis"],
};

function normalize(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/gi, "");
}

export function detectColumnMapping(header: string[]): ColumnMapping {
    const normalized = header.map((h) => ({ raw: h, norm: normalize(h) }));
    const mapping: ColumnMapping = {};

    for (const field of Object.keys(SYNONYMS) as CanonicalField[]) {
        const syns = SYNONYMS[field];
        for (const syn of syns) {
            const hit = normalized.find((h) => h.norm === syn);
            if (hit) {
                mapping[field] = hit.raw;
                break;
            }
        }
        if (mapping[field]) continue;
        // Substring fallback: any column whose normalized form contains the
        // first synonym wins (covers "actionbusinesscentral" inside a longer header).
        const partial = normalized.find((h) => h.norm.includes(syns[0]));
        if (partial) mapping[field] = partial.raw;
    }
    return mapping;
}
