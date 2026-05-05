"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import type { TestCase } from "../../lib/test-case-types";

export type CardStatus =
    | { kind: "pending" }
    | { kind: "skipped"; existingId: number }
    | { kind: "creating" }
    | { kind: "created"; id: number }
    | { kind: "failed"; error: string };

export interface TestCasePreviewCardProps {
    testCase: TestCase & { description?: string; tags?: string[] };
    status: CardStatus;
    workItemUrl?: (id: number) => string;
}

export function TestCasePreviewCard({ testCase, status, workItemUrl }: TestCasePreviewCardProps) {
    const [open, setOpen] = useState(false);

    const isSkipped = status.kind === "skipped";
    const opacity = isSkipped ? "opacity-60" : "opacity-100";

    return (
        <div className={`rounded-md border border-[#2d3136] bg-[#111827] p-3 text-sm ${opacity}`}>
            <div className="flex items-start justify-between gap-3">
                <button
                    onClick={() => setOpen((v) => !v)}
                    className="flex flex-1 items-start gap-2 text-left"
                >
                    {open ? (
                        <ChevronDown className="mt-0.5 h-4 w-4 text-slate-400" />
                    ) : (
                        <ChevronRight className="mt-0.5 h-4 w-4 text-slate-400" />
                    )}
                    <div className="flex-1">
                        <div className="font-medium text-white">{testCase.title}</div>
                        <div className="text-xs text-slate-500">
                            {testCase.steps.length} Schritte
                            {testCase.tags && testCase.tags.length > 0 && ` · ${testCase.tags.join("; ")}`}
                        </div>
                    </div>
                </button>
                <StatusBadge status={status} workItemUrl={workItemUrl} />
            </div>

            {open && (
                <div className="mt-3 space-y-3 border-t border-[#2d3136] pt-3">
                    {testCase.description && (
                        <div className="prose prose-invert prose-sm max-w-none rounded bg-[#0B1120] p-2 text-slate-300"
                             dangerouslySetInnerHTML={{ __html: testCase.description }} />
                    )}
                    <table className="w-full text-xs">
                        <thead className="text-slate-500">
                            <tr>
                                <th className="w-8 text-left">#</th>
                                <th className="text-left">Aktion</th>
                                <th className="text-left">Erwartetes Ergebnis</th>
                            </tr>
                        </thead>
                        <tbody className="text-slate-200">
                            {testCase.steps.map((s, i) => (
                                <tr key={i} className="border-t border-[#2d3136]">
                                    <td className="py-1 align-top">{i + 1}</td>
                                    <td className="py-1 align-top">{s.action}</td>
                                    <td className="py-1 align-top">{s.expected}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

function StatusBadge({ status, workItemUrl }: { status: CardStatus; workItemUrl?: (id: number) => string }) {
    if (status.kind === "skipped") {
        const href = workItemUrl?.(status.existingId);
        const inner = (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200">
                Existiert · #{status.existingId}
            </span>
        );
        return href ? <a href={href} target="_blank" rel="noreferrer">{inner}</a> : inner;
    }
    if (status.kind === "creating") {
        return (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-200">
                <Loader2 className="h-3 w-3 animate-spin" />
                Erstelle…
            </span>
        );
    }
    if (status.kind === "created") {
        const href = workItemUrl?.(status.id);
        const inner = (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Erstellt · #{status.id}
            </span>
        );
        return href ? <a href={href} target="_blank" rel="noreferrer">{inner}</a> : inner;
    }
    if (status.kind === "failed") {
        return (
            <span title={status.error} className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-xs text-rose-200">
                <AlertTriangle className="h-3 w-3" />
                Fehler
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
            Bereit
        </span>
    );
}
