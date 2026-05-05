"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import type { TestCase } from "../../lib/test-case-types";
import { TestCasePreviewCard, type CardStatus } from "./test-case-preview-card";

type EnrichedTestCase = TestCase & {
    description?: string;
    tags?: string[];
    existingId?: number | null;
};

export interface DevOpsTargets {
    projectId: string;
    areaPath: string;
    iterationPath: string;
    assignee?: string;
}

interface ProjectOption { id: string; name: string }
interface AreaNode { name: string; path: string; children?: AreaNode[] }

export interface DevOpsPushFlowProps {
    testCases: EnrichedTestCase[];
    /** Org slug for building work-item URLs (`https://dev.azure.com/{org}/{project}/_workitems/edit/{id}`). */
    orgUrlSlug?: string;
    /** Called once a successful push completes so the parent can reset its state. */
    onPushComplete?: (summary: { created: number; skipped: number; failed: number }) => void;
}

interface PushEvent {
    type: "start" | "skipped" | "creating" | "created" | "failed" | "error" | "done";
    title?: string;
    id?: number;
    existingId?: number;
    error?: string;
    message?: string;
    created?: number;
    skipped?: number;
    failed?: number;
    total?: number;
}

export function DevOpsPushFlow({ testCases, orgUrlSlug, onPushComplete }: DevOpsPushFlowProps) {
    const [projects, setProjects] = useState<ProjectOption[]>([]);
    const [areas, setAreas] = useState<AreaNode[]>([]);
    const [iterations, setIterations] = useState<AreaNode[]>([]);
    const [targets, setTargets] = useState<DevOpsTargets>({
        projectId: "",
        areaPath: "",
        iterationPath: "",
        assignee: "",
    });
    const [reviewed, setReviewed] = useState(false);
    const [pushing, setPushing] = useState(false);
    const [statuses, setStatuses] = useState<Record<string, CardStatus>>({});
    const [summary, setSummary] = useState<{ created: number; skipped: number; failed: number } | null>(null);

    useEffect(() => {
        fetch("/api/devops/projects").then((r) => r.json()).then(setProjects).catch(console.error);
    }, []);

    useEffect(() => {
        if (!targets.projectId) return;
        fetch(`/api/devops/areas?projectId=${targets.projectId}`).then((r) => r.json()).then(setAreas).catch(console.error);
        fetch(`/api/devops/iterations?projectId=${targets.projectId}`).then((r) => r.json()).then(setIterations).catch(console.error);
    }, [targets.projectId]);

    const flatNodes = (nodes: AreaNode[]): AreaNode[] => nodes.flatMap((n) => [n, ...flatNodes(n.children ?? [])]);

    const workItemUrl = useMemo(() => {
        if (!orgUrlSlug || !targets.projectId) return undefined;
        const project = projects.find((p) => p.id === targets.projectId);
        return (id: number) =>
            `https://dev.azure.com/${orgUrlSlug}/${encodeURIComponent(project?.name ?? "")}/_workitems/edit/${id}`;
    }, [orgUrlSlug, targets.projectId, projects]);

    const newCount = testCases.filter((tc) => !tc.existingId).length;
    const existingCount = testCases.filter((tc) => tc.existingId).length;
    const canPush = !pushing && reviewed && targets.projectId && targets.areaPath && targets.iterationPath && newCount > 0;

    async function handlePush() {
        setPushing(true);
        setStatuses({});
        setSummary(null);

        const resp = await fetch("/api/devops/from-csv/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targets, testCases }),
        });
        if (!resp.ok || !resp.body) {
            alert(`Push fehlgeschlagen: HTTP ${resp.status}`);
            setPushing(false);
            return;
        }
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    const evt = JSON.parse(line) as PushEvent;
                    if (evt.type === "skipped" && evt.title && evt.existingId !== undefined) {
                        setStatuses((s) => ({ ...s, [evt.title!]: { kind: "skipped", existingId: evt.existingId! } }));
                    } else if (evt.type === "created" && evt.title && evt.id !== undefined) {
                        setStatuses((s) => ({ ...s, [evt.title!]: { kind: "created", id: evt.id! } }));
                    } else if (evt.type === "failed" && evt.title) {
                        setStatuses((s) => ({ ...s, [evt.title!]: { kind: "failed", error: evt.error ?? "Unbekannt" } }));
                    } else if (evt.type === "done") {
                        const sum = { created: evt.created ?? 0, skipped: evt.skipped ?? 0, failed: evt.failed ?? 0 };
                        setSummary(sum);
                        onPushComplete?.(sum);
                    }
                } catch {
                    /* skip malformed line */
                }
            }
        }
        setPushing(false);
    }

    return (
        <div className="space-y-6">
            <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
                <h3 className="mb-3 text-sm font-medium text-slate-200">Ziele in Azure DevOps</h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Projekt</span>
                        <select
                            value={targets.projectId}
                            onChange={(e) => setTargets((t) => ({ ...t, projectId: e.target.value, areaPath: "", iterationPath: "" }))}
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                        >
                            <option value="">— wählen —</option>
                            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Area Path</span>
                        <select
                            value={targets.areaPath}
                            onChange={(e) => setTargets((t) => ({ ...t, areaPath: e.target.value }))}
                            disabled={!targets.projectId}
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white disabled:opacity-50"
                        >
                            <option value="">— wählen —</option>
                            {flatNodes(areas).map((n) => <option key={n.path} value={n.path}>{n.path}</option>)}
                        </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Iteration Path</span>
                        <select
                            value={targets.iterationPath}
                            onChange={(e) => setTargets((t) => ({ ...t, iterationPath: e.target.value }))}
                            disabled={!targets.projectId}
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white disabled:opacity-50"
                        >
                            <option value="">— wählen —</option>
                            {flatNodes(iterations).map((n) => <option key={n.path} value={n.path}>{n.path}</option>)}
                        </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                        <span className="text-slate-400">Assignee (Email, optional)</span>
                        <input
                            value={targets.assignee ?? ""}
                            onChange={(e) => setTargets((t) => ({ ...t, assignee: e.target.value }))}
                            placeholder="vorname.nachname@firma.de"
                            className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                        />
                    </label>
                </div>
            </section>

            <section>
                <h3 className="mb-3 text-sm font-medium text-slate-200">
                    Vorschau ({newCount} neu, {existingCount} existieren bereits)
                </h3>
                <div className="space-y-2">
                    {testCases.map((tc, i) => {
                        const status: CardStatus =
                            statuses[tc.title] ??
                            (tc.existingId ? { kind: "skipped", existingId: tc.existingId } : { kind: "pending" });
                        return (
                            <TestCasePreviewCard
                                key={`${tc.title}-${i}`}
                                testCase={tc}
                                status={status}
                                workItemUrl={workItemUrl}
                            />
                        );
                    })}
                </div>
            </section>

            <section className="sticky bottom-0 -mx-4 border-t border-[#2d3136] bg-[#0B1120] p-4">
                <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm text-slate-200">
                    <input
                        type="checkbox"
                        checked={reviewed}
                        onChange={(e) => setReviewed(e.target.checked)}
                        className="accent-cyan-500"
                    />
                    Ich habe die Vorschau geprüft
                </label>
                <button
                    onClick={handlePush}
                    disabled={!canPush}
                    className="inline-flex items-center gap-2 rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-cyan-500 disabled:opacity-40"
                >
                    {pushing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Test Cases anlegen ({newCount} neu, {existingCount} existieren bereits)
                </button>
                {summary && (
                    <div className="mt-3 rounded border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-200">
                        Fertig: {summary.created} erstellt, {summary.skipped} übersprungen, {summary.failed} fehlgeschlagen.
                    </div>
                )}
            </section>
        </div>
    );
}
