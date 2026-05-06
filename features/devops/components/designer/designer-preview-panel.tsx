"use client";

import { useState } from "react";
import { Trash2, Edit3, Check, X } from "lucide-react";
import type { TestCase } from "../../lib/test-case-types";
import { renderDescription, DEFAULT_DESCRIPTION_TEMPLATE } from "../../lib/test-case-templating";
import { buildTags } from "../../lib/test-case-tags";
import { DevOpsPushFlow } from "../shared/devops-push-flow";

export interface DesignerPreviewPanelProps {
    testCases: TestCase[];
    onUpdate: (updated: TestCase[]) => void;
}

export function DesignerPreviewPanel({ testCases, onUpdate }: DesignerPreviewPanelProps) {
    const [customerSlug, setCustomerSlug] = useState("");
    const [pushOpen, setPushOpen] = useState(false);
    const [editingIdx, setEditingIdx] = useState<number | null>(null);
    const [draft, setDraft] = useState<TestCase | null>(null);

    function discard(idx: number) {
        onUpdate(testCases.filter((_, i) => i !== idx));
    }

    function startEdit(idx: number) {
        setEditingIdx(idx);
        setDraft({ ...testCases[idx], steps: testCases[idx].steps.map((s) => ({ ...s })) });
    }

    function saveEdit() {
        if (editingIdx === null || !draft) return;
        const copy = [...testCases];
        copy[editingIdx] = draft;
        onUpdate(copy);
        setEditingIdx(null);
        setDraft(null);
    }

    const enriched = testCases.map((tc) => ({
        ...tc,
        description: renderDescription(DEFAULT_DESCRIPTION_TEMPLATE, tc),
        tags: buildTags(tc, { customerSlug }),
        existingId: null,
    }));

    if (pushOpen) {
        return (
            <div className="flex h-full flex-col">
                <div className="flex items-center justify-between border-b border-[#2d3136] p-3">
                    <h3 className="text-sm font-medium text-slate-200">Push nach Azure DevOps</h3>
                    <button onClick={() => setPushOpen(false)} className="text-xs text-slate-400 hover:text-white">Zurück zum Editor</button>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                    <DevOpsPushFlow
                        testCases={enriched}
                        orgUrlSlug={process.env.NEXT_PUBLIC_AZURE_DEVOPS_ORG}
                        onPushComplete={() => { /* keep panel open with summary */ }}
                    />
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-[#2d3136] p-3">
                <h3 className="text-sm font-medium text-slate-200">Entworfene Test Cases ({testCases.length})</h3>
                <div className="flex items-center gap-2">
                    <input
                        placeholder="Customer-Slug (für Tags)"
                        value={customerSlug}
                        onChange={(e) => setCustomerSlug(e.target.value)}
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1 text-xs text-white"
                    />
                    <button
                        onClick={() => setPushOpen(true)}
                        disabled={testCases.length === 0}
                        className="rounded bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
                    >
                        Nach DevOps pushen →
                    </button>
                </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {testCases.length === 0 ? (
                    <div className="rounded border border-dashed border-[#2d3136] p-6 text-center text-xs text-slate-500">
                        Noch keine Test Cases — sende eine Beschreibung im Chat.
                    </div>
                ) : testCases.map((tc, i) => editingIdx === i && draft ? (
                    <div key={i} className="rounded-md border border-cyan-500/40 bg-[#111827] p-3">
                        <input
                            value={draft.title}
                            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                            className="mb-2 w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-sm font-medium text-white"
                        />
                        {draft.steps.map((s, si) => (
                            <div key={si} className="mb-1 grid grid-cols-2 gap-2 text-xs">
                                <input value={s.action} onChange={(e) => {
                                    const steps = [...draft.steps];
                                    steps[si] = { ...steps[si], action: e.target.value };
                                    setDraft({ ...draft, steps });
                                }} className="rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-slate-200" />
                                <input value={s.expected} onChange={(e) => {
                                    const steps = [...draft.steps];
                                    steps[si] = { ...steps[si], expected: e.target.value };
                                    setDraft({ ...draft, steps });
                                }} className="rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-slate-200" />
                            </div>
                        ))}
                        <div className="mt-2 flex gap-2">
                            <button onClick={saveEdit} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-xs text-white"><Check className="h-3 w-3" /> Speichern</button>
                            <button onClick={() => { setEditingIdx(null); setDraft(null); }} className="inline-flex items-center gap-1 rounded bg-slate-700 px-2 py-1 text-xs text-white"><X className="h-3 w-3" /> Abbrechen</button>
                        </div>
                    </div>
                ) : (
                    <div key={i} className="group rounded-md border border-[#2d3136] bg-[#111827] p-3">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                                <div className="text-sm font-medium text-white">{tc.title}</div>
                                <div className="text-xs text-slate-500">{tc.steps.length} Schritte</div>
                            </div>
                            <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                                <button onClick={() => startEdit(i)} className="rounded p-1 text-slate-400 hover:bg-[#0B1120] hover:text-cyan-300"><Edit3 className="h-3 w-3" /></button>
                                <button onClick={() => discard(i)} className="rounded p-1 text-slate-400 hover:bg-[#0B1120] hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
                            </div>
                        </div>
                        <ul className="mt-2 space-y-0.5 text-xs text-slate-400">
                            {tc.steps.map((s, si) => (
                                <li key={si}><span className="text-slate-200">{si + 1}.</span> {s.action} → <span className="italic">{s.expected}</span></li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
        </div>
    );
}
