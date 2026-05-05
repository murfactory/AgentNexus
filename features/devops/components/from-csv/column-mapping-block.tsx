"use client";

import { CANONICAL_FIELDS, REQUIRED_FIELDS, type CanonicalField } from "../../lib/test-case-types";
import type { ColumnMapping } from "../../lib/csv-test-case-parser";

export interface ColumnMappingBlockProps {
    header: string[];
    mapping: ColumnMapping;
    onChange: (m: ColumnMapping) => void;
}

const FIELD_LABELS: Record<CanonicalField, string> = {
    testCaseId: "Test Case ID (optional)",
    title: "Title",
    area: "Area (optional)",
    process: "Process (optional)",
    preconditions: "Preconditions (optional)",
    outcome: "Expected Outcome (optional)",
    source: "Source (optional)",
    stepNo: "Step Nr.",
    action: "Aktion",
    expected: "Erwartetes Ergebnis",
};

export function ColumnMappingBlock({ header, mapping, onChange }: ColumnMappingBlockProps) {
    return (
        <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
            <h3 className="mb-3 text-sm font-medium text-slate-200">2. Spalten zuordnen</h3>
            <div className="space-y-2">
                {CANONICAL_FIELDS.map((field) => {
                    const required = REQUIRED_FIELDS.includes(field);
                    const value = mapping[field] ?? "";
                    const missing = required && !value;
                    return (
                        <div key={field} className="grid grid-cols-2 items-center gap-3">
                            <label className={`text-xs ${missing ? "text-rose-300" : "text-slate-300"}`}>
                                {FIELD_LABELS[field]}
                                {required && <span className="ml-1 text-rose-400">*</span>}
                            </label>
                            <select
                                value={value}
                                onChange={(e) => onChange({ ...mapping, [field]: e.target.value || undefined })}
                                className={`rounded border bg-[#111827] px-2 py-1 text-xs text-white ${missing ? "border-rose-500/50" : "border-[#2d3136]"}`}
                            >
                                <option value="">— nicht zuordnen —</option>
                                {header.map((h) => <option key={h} value={h}>{h}</option>)}
                            </select>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
