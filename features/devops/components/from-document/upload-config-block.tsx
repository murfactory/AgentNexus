"use client";

import { useEffect, useState } from "react";
import { Label } from "@/shared/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Switch } from "@/shared/components/ui/switch";
import { Button } from "@/shared/components/ui/button";
import { UploadCloud, X, Loader2 } from "lucide-react";

export interface UploadConfig {
  files: File[];
  projectId: string;
  areaPath: string;
  iterationPath: string;
  titleOnly: boolean;
}

interface Props {
  onGenerate: (cfg: UploadConfig) => void;
  disabled?: boolean;
}

export function UploadConfigBlock({ onGenerate, disabled }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [iterations, setIterations] = useState<string[]>([]);
  const [projectId, setProjectId] = useState("");
  const [areaPath, setAreaPath] = useState("");
  const [iterationPath, setIterationPath] = useState("");
  const [titleOnly, setTitleOnly] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(false);

  useEffect(() => {
    fetch("/api/devops/projects").then(r => r.json()).then(setProjects).catch(console.error);
  }, []);

  useEffect(() => {
    if (!projectId) { setAreas([]); setIterations([]); return; }
    setLoadingMeta(true);
    Promise.all([
      fetch(`/api/devops/areas?projectId=${projectId}`).then(r => r.json()),
      fetch(`/api/devops/iterations?projectId=${projectId}`).then(r => r.json()),
    ]).then(([a, i]) => { setAreas(a); setIterations(i); })
      .finally(() => setLoadingMeta(false));
    setAreaPath(""); setIterationPath("");
  }, [projectId]);

  const canGenerate = files.length > 0 && projectId && areaPath && iterationPath && !disabled;

  return (
    <div className="space-y-4 rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">1. Upload & Ziel</h3>

      <div
        className="flex flex-col items-center justify-center rounded-md border-2 border-dashed border-slate-700 bg-slate-900/40 p-6 text-slate-400 hover:border-cyan-600"
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); setFiles(prev => [...prev, ...Array.from(e.dataTransfer.files)]); }}
      >
        <UploadCloud className="mb-2 h-8 w-8" />
        <p className="text-sm">Dateien hier ablegen oder</p>
        <label className="mt-2 cursor-pointer text-sm text-cyan-400 hover:underline">
          auswählen
          <input
            type="file"
            multiple
            accept=".pdf,.docx,.pptx,.md,.txt,image/*"
            className="hidden"
            onChange={e => setFiles(prev => [...prev, ...Array.from(e.target.files ?? [])])}
          />
        </label>
        <p className="mt-1 text-xs text-slate-500">PDF, DOCX, PPTX, MD, TXT, Bild — max. 10 Dateien / 30 MB</p>
      </div>

      {files.length > 0 && (
        <ul className="space-y-1 text-sm text-slate-300">
          {files.map((f, idx) => (
            <li key={idx} className="flex items-center justify-between rounded bg-slate-900/40 px-2 py-1">
              <span>{f.name} <span className="text-xs text-slate-500">({(f.size / 1024).toFixed(0)} KB)</span></span>
              <button onClick={() => setFiles(files.filter((_, i) => i !== idx))}>
                <X className="h-4 w-4 text-slate-500 hover:text-red-400" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <Label className="text-slate-300">Target Project</Label>
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-100">
              <SelectValue placeholder="Projekt wählen…" />
            </SelectTrigger>
            <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
              {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label className="text-slate-300">Area Path</Label>
          <Select value={areaPath} onValueChange={setAreaPath} disabled={!projectId || loadingMeta}>
            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-100">
              <SelectValue placeholder={loadingMeta ? "Lade…" : "Area wählen…"} />
            </SelectTrigger>
            <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
              {areas.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label className="text-slate-300">Iteration Path</Label>
          <Select value={iterationPath} onValueChange={setIterationPath} disabled={!projectId || loadingMeta}>
            <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-100">
              <SelectValue placeholder={loadingMeta ? "Lade…" : "Iteration wählen…"} />
            </SelectTrigger>
            <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
              {iterations.map(i => <SelectItem key={i} value={i}>{i}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Switch checked={titleOnly} onCheckedChange={setTitleOnly} id="title-only" />
        <Label htmlFor="title-only" className="text-slate-300 text-sm">
          Test Cases: nur Titel generieren (schneller)
        </Label>
      </div>

      <Button
        disabled={!canGenerate}
        onClick={() => onGenerate({ files, projectId, areaPath, iterationPath, titleOnly })}
        className="bg-cyan-600 hover:bg-cyan-500 text-white"
      >
        {disabled ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Läuft…</> : "Vorschlag generieren"}
      </Button>
    </div>
  );
}
