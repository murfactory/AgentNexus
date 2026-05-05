import Papa from "papaparse";
import type { TestCase, CanonicalField } from "./test-case-types";

export type ColumnMapping = Partial<Record<CanonicalField, string>>;

export interface ParsedCsv {
    header: string[];
    rows: Record<string, string>[];
    delimiter: string;
    encoding: "utf-8" | "cp1252";
}

const STRIP_BOM = (s: string) => s.replace(/^﻿/, "");

function decodeBuffer(buf: Buffer): { text: string; encoding: "utf-8" | "cp1252" } {
    // Try UTF-8 strict (TextDecoder fatal flag rejects malformed sequences).
    try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
        return { text, encoding: "utf-8" };
    } catch {
        // Fallback: Windows-1252 (covers most legacy German exports from Excel).
        const text = new TextDecoder("windows-1252").decode(buf);
        return { text, encoding: "cp1252" };
    }
}

export function parseCsvBuffer(buffer: Buffer): ParsedCsv {
    const { text, encoding } = decodeBuffer(buffer);
    const cleanText = STRIP_BOM(text);
    // Papaparse auto-detects delimiter when delimiter:"" and skipEmptyLines.
    const result = Papa.parse<Record<string, string>>(cleanText, {
        header: true,
        skipEmptyLines: true,
        delimiter: "",
        transformHeader: (h) => h.trim(),
    });
    const header = result.meta.fields ?? [];
    const rows = result.data.map((row) => {
        const out: Record<string, string> = {};
        for (const k of Object.keys(row)) out[k] = (row[k] ?? "").toString();
        return out;
    });
    return {
        header,
        rows,
        delimiter: result.meta.delimiter || ",",
        encoding,
    };
}

function pad3(n: number): string {
    return n.toString().padStart(3, "0");
}

/**
 * Group rows by testCaseId (or auto-generate TC-001..TC-NNN when no mapping).
 * Within each group, rows are ordered by numeric stepNo and become Test Case
 * steps. Rows missing action OR expected are skipped silently.
 */
export function groupRowsToTestCases(
    rows: Record<string, string>[],
    mapping: ColumnMapping,
): TestCase[] {
    const groups = new Map<string, { firstRow: Record<string, string>; rows: Record<string, string>[] }>();
    let autoCounter = 0;
    let lastTitle = "";
    let lastAutoId = "";

    for (const row of rows) {
        let id: string;
        if (mapping.testCaseId && row[mapping.testCaseId]?.trim()) {
            id = row[mapping.testCaseId].trim();
        } else {
            // Auto-generate per decision #3: bucket *consecutive* rows with
            // the same title into one TC. Rows interleaved by title (A,B,A,B)
            // produce 4 separate TCs — we assume CSVs come pre-sorted by
            // test case (DARCO style). Mapped testCaseId column always wins
            // over this fallback.
            const title = (mapping.title && row[mapping.title]?.trim()) || "(untitled)";
            if (title !== lastTitle) {
                autoCounter += 1;
                lastAutoId = `TC-${pad3(autoCounter)}`;
                lastTitle = title;
            }
            id = lastAutoId;
        }
        const bucket = groups.get(id) ?? { firstRow: row, rows: [] };
        bucket.rows.push(row);
        groups.set(id, bucket);
    }

    const result: TestCase[] = [];
    for (const [id, { firstRow, rows: groupRows }] of groups) {
        const sorted = [...groupRows].sort((a, b) => {
            const an = mapping.stepNo ? Number(a[mapping.stepNo]) || 0 : 0;
            const bn = mapping.stepNo ? Number(b[mapping.stepNo]) || 0 : 0;
            return an - bn;
        });
        const steps = sorted
            .map((r) => ({
                action: mapping.action ? r[mapping.action]?.trim() ?? "" : "",
                expected: mapping.expected ? r[mapping.expected]?.trim() ?? "" : "",
            }))
            .filter((s) => s.action && s.expected);
        if (steps.length === 0) continue;
        result.push({
            testCaseId: id,
            title: (mapping.title ? firstRow[mapping.title]?.trim() : "") || "(untitled)",
            area: mapping.area ? firstRow[mapping.area]?.trim() || undefined : undefined,
            process: mapping.process ? firstRow[mapping.process]?.trim() || undefined : undefined,
            preconditions: mapping.preconditions ? firstRow[mapping.preconditions]?.trim() || undefined : undefined,
            outcome: mapping.outcome ? firstRow[mapping.outcome]?.trim() || undefined : undefined,
            source: mapping.source ? firstRow[mapping.source]?.trim() || undefined : undefined,
            steps,
        });
    }
    return result;
}
