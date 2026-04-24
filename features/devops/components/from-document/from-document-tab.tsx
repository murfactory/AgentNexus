"use client";

import { useEffect, useRef, useState } from "react";
import { parse as parsePartial } from "partial-json";
import { UploadConfigBlock, type UploadConfig } from "./upload-config-block";
import { GeneratorStatus, type GenStep } from "./generator-status";
import type { Proposal } from "../../lib/proposal-schema";
import { ProposalTree } from "./proposal-tree";
import { CreateActionBlock } from "./create-action-block";

export function FromDocumentTab() {
  const [step, setStep] = useState<GenStep | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [config, setConfig] = useState<UploadConfig | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/api/devops/projects").then(r => r.json()).then(setProjects).catch(console.error);
  }, []);

  const isActive = step !== null && step !== "done" && step !== "error";

  async function handleGenerate(cfg: UploadConfig) {
    setConfig(cfg);
    setProposal(null);
    setSkipped([]);
    setErrorMessage(undefined);
    setStep("extracting");

    const fd = new FormData();
    cfg.files.forEach(f => fd.append("files", f));
    fd.append("titleOnly", String(cfg.titleOnly));

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setStep("analyzing");
      const res = await fetch("/api/devops/from-document/analyze", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });
      const skippedHeader = res.headers.get("x-skipped-files");
      if (skippedHeader) {
        try {
          const list: { filename: string }[] = JSON.parse(skippedHeader);
          setSkipped(list.map(s => s.filename));
        } catch { /* ignore malformed header */ }
      }
      if (!res.ok || !res.body) {
        const msg = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(msg || `HTTP ${res.status}`);
      }
      setStep("streaming");
      let buffer = "";
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        try {
          const partial = parsePartial(buffer);
          if (partial && typeof partial === "object") {
            setProposal(partial as Proposal);
          }
        } catch {
          /* wait for more data */
        }
      }
      setStep("done");
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setStep(null);
        return;
      }
      console.error(err);
      setErrorMessage((err as Error).message);
      setStep("error");
    }
  }

  function handleDiscard() {
    abortRef.current?.abort();
    setStep(null);
    setConfig(null);
    setProposal(null);
  }

  return (
    <div className="space-y-6">
      <UploadConfigBlock onGenerate={handleGenerate} disabled={isActive} />
      {step && <GeneratorStatus step={step} skipped={skipped} errorMessage={errorMessage} />}
      {proposal && <ProposalTree proposal={proposal} onChange={setProposal} />}
      {proposal && config && (
        <CreateActionBlock
          proposal={proposal}
          projectId={config.projectId}
          projectName={projects.find(p => p.id === config.projectId)?.name ?? config.projectId}
          areaPath={config.areaPath}
          iterationPath={config.iterationPath}
          onDiscard={() => { setProposal(null); setConfig(null); setStep(null); }}
        />
      )}
      {isActive && (
        <button onClick={handleDiscard} className="text-sm text-slate-400 hover:text-red-400 underline">
          Abbrechen
        </button>
      )}
    </div>
  );
}
