"use client";

import { useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import type { Proposal } from "../../lib/proposal-schema";

interface Props {
  proposal: Proposal;
  projectId: string;
  projectName: string;
  areaPath: string;
  iterationPath: string;
  onDiscard: () => void;
}

interface Counts { epics: number; features: number; requirements: number; tasks: number; testCases: number; total: number; }

function countItems(p: Proposal): Counts {
  const epics = p.epics?.length ?? 0;
  let features = 0, requirements = 0, tasks = 0, testCases = 0;
  for (const e of p.epics ?? []) {
    features += e.features?.length ?? 0;
    for (const f of e.features ?? []) {
      requirements += f.requirements?.length ?? 0;
      for (const r of f.requirements ?? []) {
        tasks += r.tasks?.length ?? 0;
        for (const t of r.tasks ?? []) testCases += t.testCases?.length ?? 0;
      }
    }
  }
  return { epics, features, requirements, tasks, testCases, total: epics + features + requirements + tasks + testCases };
}

export function CreateActionBlock(props: Props) {
  const c = countItems(props.proposal);
  const [creating, setCreating] = useState(false);
  const [progress, setProgress] = useState({ created: 0, total: c.total, current: "" });
  const [result, setResult] = useState<{ successes: number[]; failures: { title: string; error: string }[] } | null>(null);

  async function handleCreate() {
    setCreating(true);
    setResult(null);
    setProgress({ created: 0, total: c.total, current: "" });
    const res = await fetch("/api/devops/from-document/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: props.projectId,
        areaPath: props.areaPath,
        iterationPath: props.iterationPath,
        proposal: props.proposal,
      }),
    });
    if (!res.ok || !res.body) {
      setCreating(false);
      setResult({ successes: [], failures: [{ title: "Request", error: await res.text() }] });
      return;
    }
    const reader = res.body.getReader();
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
          const evt = JSON.parse(line);
          if (evt.type === "progress") setProgress({ created: evt.created, total: evt.total, current: evt.currentTitle });
          if (evt.type === "done") setResult({ successes: evt.successes, failures: evt.failures });
        } catch { /* ignore malformed line */ }
      }
    }
    setCreating(false);
  }

  if (c.total === 0) return null;

  return (
    <div className="space-y-3 rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">3. Anlegen</h3>
      <p className="text-sm text-slate-300">
        <strong>{c.epics}</strong> Epics, <strong>{c.features}</strong> Features, <strong>{c.requirements}</strong> Requirements,{" "}
        <strong>{c.tasks}</strong> Tasks, <strong>{c.testCases}</strong> Test Cases werden in <em>{props.projectName}</em> (Area {props.areaPath}) angelegt.
      </p>

      {creating && (
        <div>
          <div className="text-xs text-slate-400">{progress.created} / {progress.total} — {progress.current}</div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded bg-slate-800">
            <div className="h-full bg-cyan-600 transition-all" style={{ width: `${(progress.created / Math.max(1, progress.total)) * 100}%` }} />
          </div>
        </div>
      )}

      {result && (
        <div className="rounded border border-slate-700 bg-slate-900/60 p-3 text-sm">
          <div className="flex items-center gap-2 text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {result.successes.length} Work Items angelegt
          </div>
          {result.failures.length > 0 && (
            <details className="mt-2">
              <summary className="flex cursor-pointer items-center gap-2 text-amber-400">
                <AlertTriangle className="h-4 w-4" />
                {result.failures.length} fehlgeschlagen
              </summary>
              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                {result.failures.map((f, i) => <li key={i}><strong>{f.title}:</strong> {f.error}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <Button disabled={creating} onClick={handleCreate} className="bg-cyan-600 hover:bg-cyan-500">
          {creating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Lege an…</> : "In DevOps anlegen"}
        </Button>
        <Button variant="outline" disabled={creating} onClick={props.onDiscard}>Verwerfen</Button>
      </div>
    </div>
  );
}
