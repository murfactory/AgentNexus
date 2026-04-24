# DevOps — Work Items aus Dokument anlegen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Drittes Top-Level-Tab im DevOps-Dashboard, über das User per Multi-File-Upload (PDF/DOCX/PPTX/MD/TXT/Bild) eine vollständige Work-Item-Hierarchie (Epic → Feature → Requirement → Task → Test Case) per KI generieren, editieren und in einem existierenden Azure-DevOps-Projekt in einer Area anlegen.

**Architecture:** Streaming-Flow über Vercel AI SDK `streamObject` mit Zod-Schema, Claude Sonnet 4.6 (Fallback gpt-4o) via Azure Foundry. Backend-Extractor dispatcht Dateien formatspezifisch zu Text. Create-Endpoint legt Items parallel pro Epic (Concurrency 3) in DevOps an mit Link-Relations.

**Tech Stack:** Next.js 15 (App Router), React, Tailwind, Vercel AI SDK, Zod, `mammoth` (DOCX), `officeparser` (PPTX), `pdf-parse` (bestehend), Azure DevOps REST API, NextAuth Entra-SSO.

**Repo-Konventionen:**
- Feature-Branch: `feature/devops-from-document` (von `main`, eigenes Worktree)
- Keine automatisierten Tests — Verifikation via Dev-Server + Browser
- UI-Texte Deutsch, Code/Kommentare Englisch
- Dark Theme `bg-[#0B1120]`, Cards `bg-[#1a1d21]`, Borders `border-[#2d3136]`
- Page-Layout-Contract beachten (kein eigener TopBar, keine eigene `min-h-screen`)

**Spec:** [2026-04-23-devops-from-document-design.md](../specs/2026-04-23-devops-from-document-design.md)

---

### Task 0: Branch & Worktree setup

**Files:** keine

- [ ] **Step 1: Worktree + Branch anlegen**

```bash
cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App"
git fetch origin
git worktree add ../Nexus-App-devops-from-document -b feature/devops-from-document origin/main
cd ../Nexus-App-devops-from-document
```

- [ ] **Step 2: Dependencies installieren**

```bash
npm install mammoth officeparser
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore(devops-from-document): add mammoth + officeparser deps"
```

---

### Task 1: Claude Sonnet 4.6 über Foundry im AI-Service registrieren

**Files:**
- Modify: `shared/config/models.ts`
- Modify: `shared/lib/ai/ai-service.ts`
- Modify: `azure-env.example`

- [ ] **Step 1: Model-Eintrag hinzufügen**

In `shared/config/models.ts` in der `AVAILABLE_MODELS`-Liste ergänzen (im Block der Foundry-Azure-Modelle):

```ts
{ value: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6 (Azure Foundry)' },
```

- [ ] **Step 2: Foundry-Claude-Provider in `getVercelAIModel` ergänzen**

In `shared/lib/ai/ai-service.ts` in `getVercelAIModel(modelId)` einen neuen Branch für `claude-sonnet-4-6` hinzufügen. Wir nutzen `createAzure` mit den neuen Env-Variablen:

```ts
if (modelId === 'claude-sonnet-4-6') {
  const endpoint = process.env.AZURE_FOUNDRY_CLAUDE_ENDPOINT;
  const apiKey = process.env.AZURE_FOUNDRY_CLAUDE_API_KEY;
  const deployment = process.env.AZURE_FOUNDRY_CLAUDE_DEPLOYMENT;
  if (!endpoint || !apiKey || !deployment) {
    throw new Error('AZURE_FOUNDRY_CLAUDE_* env vars are missing');
  }
  const azure = createAzure({
    resourceName: new URL(endpoint).hostname.split('.')[0],
    apiKey,
    apiVersion: '2024-12-01-preview',
  });
  return azure(deployment);
}
```

Analog in `getAIModel` und — falls nötig — in allen Dispatcher-Funktionen ergänzen.

- [ ] **Step 3: Env-Beispiel erweitern**

In `azure-env.example` anhängen:

```
# Azure AI Foundry — Claude Sonnet 4.6 (optional, Fallback auf gpt-4o)
AZURE_FOUNDRY_CLAUDE_ENDPOINT=
AZURE_FOUNDRY_CLAUDE_DEPLOYMENT=
AZURE_FOUNDRY_CLAUDE_API_KEY=
```

- [ ] **Step 4: Manuell verifizieren**

Dev-Server starten (`npm run dev`), im Browser `http://localhost:3000` öffnen, TypeScript-Build prüfen (keine Fehler in Konsole). Modell-Dropdown (falls sichtbar im Swarm/Agents-Feature) sollte neuen Eintrag zeigen.

- [ ] **Step 5: Commit**

```bash
git add shared/config/models.ts shared/lib/ai/ai-service.ts azure-env.example
git commit -m "feat(ai): register Claude Sonnet 4.6 via Azure Foundry"
```

---

### Task 2: Proposal-Schema (Zod) anlegen

**Files:**
- Create: `features/devops/lib/proposal-schema.ts`

- [ ] **Step 1: Schema-Datei schreiben**

```ts
import { z } from "zod";

export const TestCaseStepSchema = z.object({
  step: z.string().describe("Was der Tester tut"),
  expected: z.string().describe("Was dabei passieren soll"),
});

export const TestCaseSchema = z.object({
  title: z.string().min(1),
  steps: z.array(TestCaseStepSchema).optional(),
  expectedResult: z.string().optional(),
});

export const TaskSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  testCases: z.array(TestCaseSchema),
});

export const RequirementSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  tasks: z.array(TaskSchema),
});

export const FeatureSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  requirements: z.array(RequirementSchema),
});

export const EpicSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  features: z.array(FeatureSchema),
});

export const ProposalSchema = z.object({
  epics: z.array(EpicSchema),
});

export type TestCaseStep = z.infer<typeof TestCaseStepSchema>;
export type TestCase = z.infer<typeof TestCaseSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type Requirement = z.infer<typeof RequirementSchema>;
export type Feature = z.infer<typeof FeatureSchema>;
export type Epic = z.infer<typeof EpicSchema>;
export type Proposal = z.infer<typeof ProposalSchema>;

export type WorkItemKind = "Epic" | "Feature" | "Requirement" | "Task" | "Test Case";
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```
Erwartet: keine Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/devops/lib/proposal-schema.ts
git commit -m "feat(devops-from-document): add proposal zod schema"
```

---

### Task 3: Document-Extractor anlegen (PDF, DOCX, PPTX, MD/TXT, Bild)

**Files:**
- Create: `features/devops/lib/document-extractor.ts`

- [ ] **Step 1: Extractor-Modul schreiben**

```ts
import mammoth from "mammoth";
import officeparser from "officeparser";
import pdf from "pdf-parse";

export interface ExtractedDocument {
  filename: string;
  mimeType: string;
  textContent?: string;
  imageBase64?: string;
  error?: string;
}

export const MAX_FILES = 10;
export const MAX_TOTAL_BYTES = 30 * 1024 * 1024;

const TEXT_MIME_PREFIXES = ["text/", "application/json"];

export async function extractDocument(
  file: File
): Promise<ExtractedDocument> {
  const filename = file.name;
  const mimeType = file.type || "application/octet-stream";

  try {
    if (mimeType === "application/pdf") {
      const buf = Buffer.from(await file.arrayBuffer());
      const parsed = await pdf(buf);
      return { filename, mimeType, textContent: parsed.text };
    }
    if (
      mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const buf = Buffer.from(await file.arrayBuffer());
      const { value } = await mammoth.extractRawText({ buffer: buf });
      return { filename, mimeType, textContent: value };
    }
    if (
      mimeType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    ) {
      const buf = Buffer.from(await file.arrayBuffer());
      const text = await officeparser.parseOfficeAsync(buf);
      return { filename, mimeType, textContent: String(text) };
    }
    if (mimeType.startsWith("image/")) {
      const buf = Buffer.from(await file.arrayBuffer());
      return { filename, mimeType, imageBase64: buf.toString("base64") };
    }
    if (TEXT_MIME_PREFIXES.some((p) => mimeType.startsWith(p)) || /\.(md|txt)$/i.test(filename)) {
      const textContent = await file.text();
      return { filename, mimeType, textContent };
    }
    return { filename, mimeType, error: `Unsupported format: ${mimeType}` };
  } catch (err) {
    return {
      filename,
      mimeType,
      error: err instanceof Error ? err.message : "Extraction failed",
    };
  }
}

export async function extractAll(files: File[]): Promise<ExtractedDocument[]> {
  if (files.length > MAX_FILES) {
    throw new Error(`Too many files (max ${MAX_FILES})`);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_TOTAL_BYTES) {
    throw new Error(`Upload too large (max ${MAX_TOTAL_BYTES / (1024 * 1024)} MB)`);
  }
  return Promise.all(files.map(extractDocument));
}

export function buildConcatenatedText(docs: ExtractedDocument[]): string {
  return docs
    .filter((d) => d.textContent)
    .map((d) => `--- DATEI: ${d.filename} ---\n${d.textContent}`)
    .join("\n\n");
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```
Erwartet: keine Fehler. Falls `officeparser` keine Types liefert: `shared/global.d.ts` ergänzen mit `declare module "officeparser";`.

- [ ] **Step 3: Commit**

```bash
git add features/devops/lib/document-extractor.ts shared/global.d.ts
git commit -m "feat(devops-from-document): add document extractor for PDF/DOCX/PPTX/MD/TXT/Image"
```

---

### Task 4: Proposal-Generator (Prompt + Model-Routing)

**Files:**
- Create: `features/devops/lib/proposal-generator.ts`

- [ ] **Step 1: Generator schreiben**

```ts
import { streamObject } from "ai";
import { getVercelAIModel } from "@/shared/lib/ai/ai-service";
import { ProposalSchema } from "./proposal-schema";
import { ExtractedDocument } from "./document-extractor";

const DEFAULT_MODEL = (process.env.DEVOPS_PROPOSAL_MODEL ?? "claude-sonnet-4-6") as
  | "claude-sonnet-4-6"
  | "gpt-4o";

function buildSystemPrompt(titleOnlyTestCases: boolean): string {
  return [
    "Du bist Senior Business Analyst für ERP/BC-Projekte bei RSM.",
    "Aus dem/den gegebenen Dokument(en) leitest du eine vollständige Azure-DevOps-Work-Item-Hierarchie ab.",
    "Hierarchie und Bedeutung:",
    "- Epic: strategisches Modul oder große funktionale Domäne.",
    "- Feature: konkrete Capability innerhalb eines Epics.",
    "- Requirement: klar abgrenzbares Funktions-Bundle innerhalb eines Features.",
    "- Task: konkret umsetzbare Entwicklungsaufgabe (1-3 Tage Aufwand).",
    "- Test Case: Akzeptanztest pro Task, beschreibt überprüfbares Verhalten.",
    "Titel kurz, klar, sachlich. Descriptions ausformuliert, aber knapp.",
    "Antworte in der Sprache der Dokumente.",
    titleOnlyTestCases
      ? "Für Test Cases NUR title setzen, KEINE steps oder expectedResult."
      : "Für Test Cases steps[] (step+expected) und expectedResult liefern.",
  ].join("\n");
}

function buildUserContent(
  concatenatedText: string,
  images: ExtractedDocument[]
) {
  const parts: any[] = [];
  if (concatenatedText.trim().length > 0) {
    parts.push({
      type: "text",
      text: `Inhalte der Dokumente:\n\n${concatenatedText}`,
    });
  }
  for (const img of images) {
    if (img.imageBase64) {
      parts.push({
        type: "image",
        image: `data:${img.mimeType};base64,${img.imageBase64}`,
      });
    }
  }
  parts.push({
    type: "text",
    text: "Leite daraus eine vollständige Work-Item-Struktur ab.",
  });
  return parts;
}

export function streamProposal(args: {
  concatenatedText: string;
  images: ExtractedDocument[];
  titleOnlyTestCases: boolean;
  signal?: AbortSignal;
}) {
  let model;
  try {
    model = getVercelAIModel(DEFAULT_MODEL);
  } catch (e) {
    console.warn(
      `[devops-from-document] Falling back to gpt-4o: ${(e as Error).message}`
    );
    model = getVercelAIModel("gpt-4o");
  }

  return streamObject({
    model,
    schema: ProposalSchema,
    system: buildSystemPrompt(args.titleOnlyTestCases),
    messages: [
      { role: "user", content: buildUserContent(args.concatenatedText, args.images) as any },
    ],
    abortSignal: args.signal,
  });
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```
Erwartet: keine Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/devops/lib/proposal-generator.ts
git commit -m "feat(devops-from-document): add proposal generator with streamObject"
```

---

### Task 5: Analyze-Endpoint (`POST /api/devops/from-document/analyze`)

**Files:**
- Create: `app/api/devops/from-document/analyze/route.ts`

- [ ] **Step 1: Route schreiben**

```ts
import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { extractAll, buildConcatenatedText } from "@/features/devops/lib/document-extractor";
import { streamProposal } from "@/features/devops/lib/proposal-generator";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const tile = await requireTileAccess("devops");
  if (!tile.ok) return new Response("Forbidden", { status: 403 });

  const form = await req.formData();
  const titleOnly = form.get("titleOnly") === "true";
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) return new Response("No files", { status: 400 });

  let docs;
  try {
    docs = await extractAll(files);
  } catch (e) {
    return new Response((e as Error).message, { status: 400 });
  }

  const skipped = docs.filter((d) => d.error);
  const extracted = docs.filter((d) => !d.error);
  const concatenatedText = buildConcatenatedText(extracted);
  const images = extracted.filter((d) => d.imageBase64);

  if (!concatenatedText && images.length === 0) {
    return new Response(
      JSON.stringify({ error: "No readable content in uploads", skipped }),
      { status: 400 }
    );
  }

  const result = streamProposal({
    concatenatedText,
    images,
    titleOnlyTestCases: titleOnly,
    signal: req.signal,
  });

  const response = result.toTextStreamResponse();
  if (skipped.length > 0) {
    response.headers.set(
      "x-skipped-files",
      JSON.stringify(skipped.map((d) => ({ filename: d.filename, error: d.error })))
    );
  }
  return response;
}
```

- [ ] **Step 2: Manuelle Verifikation**

Dev-Server starten. In Browser-DevTools ein multipart/form-data-POST absetzen:

```js
const fd = new FormData();
const blob = new Blob(["Epic: Kundenstammdaten\n- Feature: Kundenanlage"], { type: "text/plain" });
fd.append("files", blob, "spec.md");
fd.append("titleOnly", "false");
const r = await fetch("/api/devops/from-document/analyze", { method: "POST", body: fd });
const text = await r.text();
console.log(text);
```
Erwartet: Stream mit JSON-Partials, am Ende ein vollständiges Proposal-Objekt mit `epics[]`.

- [ ] **Step 3: Commit**

```bash
git add app/api/devops/from-document/analyze/route.ts
git commit -m "feat(devops-from-document): add analyze endpoint with streaming"
```

---

### Task 6: DevOps-Service um Areas/Iterations/createBatch-Helper erweitern

**Files:**
- Modify: `shared/lib/services/azure-devops-service.ts`

- [ ] **Step 1: Helper für Areas/Iterations prüfen**

Öffne `shared/lib/services/azure-devops-service.ts` und prüfe, ob Funktionen `listAreas(projectId)` und `listIterations(projectId)` existieren. Falls nicht, ergänzen:

```ts
async listAreas(projectId: string): Promise<string[]> {
  const res = await this.get(`${projectId}/_apis/wit/classificationnodes/areas?$depth=5&api-version=7.0`);
  const out: string[] = [];
  const walk = (node: any, prefix: string) => {
    const path = prefix ? `${prefix}\\${node.name}` : node.name;
    out.push(path);
    (node.children ?? []).forEach((c: any) => walk(c, path));
  };
  walk(res, "");
  return out;
}

async listIterations(projectId: string): Promise<string[]> {
  const res = await this.get(`${projectId}/_apis/wit/classificationnodes/iterations?$depth=5&api-version=7.0`);
  const out: string[] = [];
  const walk = (node: any, prefix: string) => {
    const path = prefix ? `${prefix}\\${node.name}` : node.name;
    out.push(path);
    (node.children ?? []).forEach((c: any) => walk(c, path));
  };
  walk(res, "");
  return out;
}
```

- [ ] **Step 2: Link-Helper für Test-Cases**

Falls nicht vorhanden, ergänze eine Methode `linkWorkItems(sourceId, targetId, relation)`:

```ts
async linkWorkItems(sourceId: number, targetId: number, relation: string, projectId?: string) {
  const body = [{
    op: "add",
    path: "/relations/-",
    value: {
      rel: relation,
      url: `${this.baseUrl}/_apis/wit/workItems/${targetId}`,
    }
  }];
  return this.patch(`${projectId ?? ""}/_apis/wit/workitems/${sourceId}?api-version=7.0`, body, "application/json-patch+json");
}
```

Relation-Strings:
- Parent → `System.LinkTypes.Hierarchy-Forward` (von Parent nach Child)
- Test Case → Task: `Microsoft.VSTS.Common.TestedBy-Forward` (vom Task zum Test Case; Source = Task, Target = Test Case)

- [ ] **Step 3: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add shared/lib/services/azure-devops-service.ts
git commit -m "feat(devops-service): add area/iteration listing and link-work-items helper"
```

---

### Task 7: Areas/Iterations-Endpoints

**Files:**
- Create: `app/api/devops/areas/route.ts`
- Create: `app/api/devops/iterations/route.ts`

- [ ] **Step 1: Areas-Route**

```ts
import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getDevOpsService } from "@/shared/lib/services/azure-devops-service";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const tile = await requireTileAccess("devops");
  if (!tile.ok) return new Response("Forbidden", { status: 403 });

  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) return new Response("projectId required", { status: 400 });
  const svc = await getDevOpsService(session);
  const areas = await svc.listAreas(projectId);
  return Response.json(areas);
}
```

- [ ] **Step 2: Iterations-Route — analog mit `listIterations`**

Dieselbe Struktur wie Areas-Route, nur Methode ausgetauscht.

- [ ] **Step 3: Manuelle Verifikation**

Nach `npm run dev` im Browser: `http://localhost:3000/api/devops/areas?projectId=<id>` (angemeldet) → JSON-Array mit Area-Pfaden.

- [ ] **Step 4: Commit**

```bash
git add app/api/devops/areas app/api/devops/iterations
git commit -m "feat(devops): add areas and iterations list endpoints"
```

---

### Task 8: Top-Level-Tab-Refactor im DevOps-Dashboard

**Files:**
- Create: `features/devops/components/copy-project-tab.tsx`
- Modify: `features/devops/components/devops-dashboard.tsx`

- [ ] **Step 1: Copy-Flow extrahieren**

Den gesamten aktuellen Render-Inhalt von `devops-dashboard.tsx` (alles innerhalb des `return (...)` der Komponente) 1:1 in eine neue Komponente `copy-project-tab.tsx` kopieren, inklusive aller useState/useEffect/handlers. Die Komponente exportiert `CopyProjectTab` und nimmt keine Props. Kein Verhalten ändern.

- [ ] **Step 2: Dashboard zu Tab-Wrapper machen**

`devops-dashboard.tsx` wird schlank:

```tsx
"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { CopyProjectTab } from "./copy-project-tab";
import { FromDocumentTab } from "./from-document/from-document-tab";
import { usePageTitle } from "@/shared/components/page-title";

export function DevOpsDashboard() {
  usePageTitle("Azure DevOps");
  return (
    <div className="p-6">
      <Tabs defaultValue="copy" className="w-full">
        <TabsList className="grid w-full max-w-xl grid-cols-2 bg-slate-800 text-slate-400 p-1">
          <TabsTrigger value="copy" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Projekt kopieren
          </TabsTrigger>
          <TabsTrigger value="from-document" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Aus Dokument anlegen
          </TabsTrigger>
        </TabsList>
        <TabsContent value="copy" className="mt-6">
          <CopyProjectTab />
        </TabsContent>
        <TabsContent value="from-document" className="mt-6">
          <FromDocumentTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

- [ ] **Step 3: Stub für FromDocumentTab**

`features/devops/components/from-document/from-document-tab.tsx`:

```tsx
"use client";
export function FromDocumentTab() {
  return <div className="text-slate-400">Tab-Inhalt folgt…</div>;
}
```

- [ ] **Step 4: Manuell verifizieren**

Dev-Server, `/devops` im Browser. Beide Tabs sichtbar, Copy-Tab zeigt unverändert den alten Flow, From-Document-Tab zeigt Platzhalter.

- [ ] **Step 5: Commit**

```bash
git add features/devops/components/
git commit -m "refactor(devops): extract copy-project into its own tab, scaffold from-document tab"
```

---

### Task 9: Upload-Config-Block (UI, keine API-Calls)

**Files:**
- Create: `features/devops/components/from-document/upload-config-block.tsx`

- [ ] **Step 1: Komponente schreiben**

```tsx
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
```

- [ ] **Step 2: Manuell verifizieren**

Dev-Server. `/devops` → Tab "Aus Dokument anlegen" zeigt den Block mit Drop-Zone und Dropdowns. Projekt auswählen → Area+Iteration füllen sich. Generate-Button bleibt disabled bis Files + Projekt + Area + Iteration gesetzt.

- [ ] **Step 3: Commit**

```bash
git add features/devops/components/from-document/upload-config-block.tsx
git commit -m "feat(devops-from-document): add upload-config block UI"
```

---

### Task 10: Streaming-Analyze im Client + Status-Anzeige

**Files:**
- Create: `features/devops/components/from-document/generator-status.tsx`
- Modify: `features/devops/components/from-document/from-document-tab.tsx`

- [ ] **Step 1: Status-Komponente**

```tsx
"use client";
import { CheckCircle2, Loader2 } from "lucide-react";

export type GenStep = "extracting" | "analyzing" | "streaming" | "done" | "error";

interface Props {
  step: GenStep;
  skipped: string[];
  errorMessage?: string;
}

const STEP_ORDER: GenStep[] = ["extracting", "analyzing", "streaming", "done"];
const LABELS: Record<GenStep, string> = {
  extracting: "Dateien extrahieren",
  analyzing: "KI analysieren",
  streaming: "Tree aufbauen",
  done: "Fertig",
  error: "Fehler",
};

export function GeneratorStatus({ step, skipped, errorMessage }: Props) {
  if (step === "error") return <div className="rounded border border-red-700 bg-red-900/30 p-3 text-sm text-red-200">{errorMessage ?? "Fehler bei der Generierung"}</div>;
  const currentIdx = STEP_ORDER.indexOf(step);
  return (
    <div className="space-y-2 rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <div className="flex items-center gap-3 text-sm text-slate-300">
        {STEP_ORDER.slice(0, -1).map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            {i < currentIdx ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : i === currentIdx ? <Loader2 className="h-4 w-4 animate-spin text-cyan-400" /> : <div className="h-4 w-4 rounded-full border border-slate-600" />}
            <span className={i <= currentIdx ? "text-slate-200" : "text-slate-500"}>{LABELS[s]}</span>
            {i < STEP_ORDER.length - 2 && <span className="text-slate-600">→</span>}
          </div>
        ))}
      </div>
      {skipped.length > 0 && (
        <p className="text-xs text-amber-400">Übersprungen: {skipped.join(", ")}</p>
      )}
    </div>
  );
}
```

- [ ] **Step 2: From-Document-Tab mit Streaming-Logik**

Ersetze den Inhalt von `from-document-tab.tsx`:

```tsx
"use client";

import { useState, useRef } from "react";
import { experimental_useObject as useObject } from "ai/react";
import { UploadConfigBlock, UploadConfig } from "./upload-config-block";
import { GeneratorStatus, GenStep } from "./generator-status";
import { ProposalSchema, type Proposal } from "../../lib/proposal-schema";

export function FromDocumentTab() {
  const [step, setStep] = useState<GenStep | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [config, setConfig] = useState<UploadConfig | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { object, submit, isLoading, error, stop } = useObject<Proposal>({
    api: "/api/devops/from-document/analyze",
    schema: ProposalSchema,
  });

  async function handleGenerate(cfg: UploadConfig) {
    setConfig(cfg);
    setStep("extracting");
    setSkipped([]);

    const fd = new FormData();
    cfg.files.forEach(f => fd.append("files", f));
    fd.append("titleOnly", String(cfg.titleOnly));

    const controller = new AbortController();
    abortRef.current = controller;
    setStep("analyzing");
    try {
      // useObject doesn't accept FormData directly — call fetch ourselves then feed JSON into useObject via body override
      const res = await fetch("/api/devops/from-document/analyze", { method: "POST", body: fd, signal: controller.signal });
      const skippedHeader = res.headers.get("x-skipped-files");
      if (skippedHeader) setSkipped(JSON.parse(skippedHeader).map((s: any) => s.filename));
      if (!res.ok) throw new Error(await res.text());
      setStep("streaming");
      await submit({ __rawResponse: res } as any); // see note below
      setStep("done");
    } catch (e) {
      console.error(e);
      setStep("error");
    }
  }

  function handleDiscard() {
    abortRef.current?.abort();
    stop();
    setStep(null);
    setConfig(null);
  }

  return (
    <div className="space-y-6">
      <UploadConfigBlock onGenerate={handleGenerate} disabled={isLoading || step === "streaming"} />
      {step && <GeneratorStatus step={step} skipped={skipped} errorMessage={error?.message} />}
      {/* proposal tree + create action follow in later tasks */}
      {object && <pre className="rounded bg-slate-950 p-3 text-xs text-slate-300 overflow-auto">{JSON.stringify(object, null, 2)}</pre>}
      {step && step !== "done" && step !== "error" && (
        <button onClick={handleDiscard} className="text-sm text-slate-400 hover:text-red-400 underline">Abbrechen</button>
      )}
    </div>
  );
}
```

**Note:** `useObject` aus dem AI SDK konsumiert normalerweise JSON-Requests. Da wir multipart/form-data brauchen, nutzen wir direkten `fetch` und consume den Stream manuell. Falls `experimental_useObject` FormData nicht unterstützt, schreibe einen einfachen Stream-Consumer, der `res.body.getReader()` liest und Partial-JSON akkumuliert:

```tsx
import { parsePartialJson } from "@/shared/lib/parse-partial-json"; // oder eigener Helper
// reader schleife:
let buffer = "";
const reader = res.body!.getReader();
const decoder = new TextDecoder();
while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  const parsed = parsePartialJson(buffer);
  if (parsed) setProposal(parsed as Proposal);
}
```

Falls kein `parse-partial-json` vorhanden → `npm i partial-json` und `import { parse } from "partial-json"` nutzen. Fallback direkt hier im File implementieren (wrap try/catch um JSON.parse bis Buffer parsebar ist).

- [ ] **Step 3: Implementation finalisieren**

Wegen Multipart + Streaming nutze den manuellen Reader-Ansatz:

```bash
npm install partial-json
```

Und setze in `handleGenerate`:

```ts
import { parse as parsePartial } from "partial-json";

const res = await fetch("/api/devops/from-document/analyze", { method: "POST", body: fd, signal: controller.signal });
if (!res.ok) throw new Error(await res.text());
const skippedHeader = res.headers.get("x-skipped-files");
if (skippedHeader) setSkipped(JSON.parse(skippedHeader).map((s: any) => s.filename));
setStep("streaming");

let buffer = "";
const reader = res.body!.getReader();
const decoder = new TextDecoder();
while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  try {
    const partial = parsePartial(buffer);
    setProposal(partial as Proposal);
  } catch { /* ignore, wait for more data */ }
}
setStep("done");
```

Und ersetze den `useObject`-Import durch lokalen `useState<Proposal>` in der Komponente. `object` aus dem useObject-Snippet wird durch diesen lokalen State ersetzt.

- [ ] **Step 4: Manuell verifizieren**

Dev-Server, Tab "Aus Dokument anlegen", einfache MD-Datei hochladen, Projekt+Area+Iteration wählen, "Vorschlag generieren" klicken. Step-Ticker läuft durch, `pre`-Block zeigt den streaming JSON-Partial-Output live.

- [ ] **Step 5: Commit**

```bash
git add features/devops/components/from-document/ package.json package-lock.json
git commit -m "feat(devops-from-document): wire upload -> streaming analyze in client"
```

---

### Task 11: Proposal-Tree (Display, noch nicht editierbar)

**Files:**
- Create: `features/devops/components/from-document/proposal-tree.tsx`
- Create: `features/devops/components/from-document/proposal-node.tsx`
- Modify: `features/devops/components/from-document/from-document-tab.tsx`

- [ ] **Step 1: Node-Komponente**

`proposal-node.tsx`:

```tsx
"use client";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState, ReactNode } from "react";
import type { WorkItemKind } from "../../lib/proposal-schema";

const COLORS: Record<WorkItemKind, string> = {
  "Epic": "bg-purple-700",
  "Feature": "bg-indigo-600",
  "Requirement": "bg-blue-600",
  "Task": "bg-yellow-600",
  "Test Case": "bg-emerald-600",
};

interface Props {
  kind: WorkItemKind;
  title: string;
  description?: string;
  children?: ReactNode;
  defaultOpen?: boolean;
}

export function ProposalNode({ kind, title, description, children, defaultOpen = true }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-l border-slate-700 pl-3">
      <div className="flex items-start gap-2 py-1">
        <button onClick={() => setOpen(!open)} className="mt-0.5 text-slate-500 hover:text-slate-300">
          {children ? (open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />) : <span className="inline-block h-4 w-4" />}
        </button>
        <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white ${COLORS[kind]}`}>{kind}</span>
        <div className="flex-1">
          <div className="text-sm text-slate-100">{title}</div>
          {description && <div className="text-xs text-slate-400">{description}</div>}
        </div>
      </div>
      {open && children && <div className="ml-5">{children}</div>}
    </div>
  );
}
```

- [ ] **Step 2: Tree-Komponente**

`proposal-tree.tsx`:

```tsx
"use client";
import type { Proposal } from "../../lib/proposal-schema";
import { ProposalNode } from "./proposal-node";

interface Props { proposal: Proposal; }

export function ProposalTree({ proposal }: Props) {
  return (
    <div className="space-y-1 rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">2. Vorschlag</h3>
      {(proposal.epics ?? []).map((epic, ei) => (
        <ProposalNode key={ei} kind="Epic" title={epic.title ?? ""} description={epic.description}>
          {(epic.features ?? []).map((feature, fi) => (
            <ProposalNode key={fi} kind="Feature" title={feature.title ?? ""} description={feature.description}>
              {(feature.requirements ?? []).map((req, ri) => (
                <ProposalNode key={ri} kind="Requirement" title={req.title ?? ""} description={req.description}>
                  {(req.tasks ?? []).map((task, ti) => (
                    <ProposalNode key={ti} kind="Task" title={task.title ?? ""} description={task.description}>
                      {(task.testCases ?? []).map((tc, tci) => (
                        <ProposalNode key={tci} kind="Test Case" title={tc.title ?? ""} description={tc.expectedResult} />
                      ))}
                    </ProposalNode>
                  ))}
                </ProposalNode>
              ))}
            </ProposalNode>
          ))}
        </ProposalNode>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: In Tab einbinden**

In `from-document-tab.tsx` den `<pre>` durch `{proposal && <ProposalTree proposal={proposal} />}` ersetzen.

- [ ] **Step 4: Manuell verifizieren**

Dev-Server, Upload + Generate. Tree baut sich live auf: Epics erscheinen, dann Features usw. Chevrons funktionieren.

- [ ] **Step 5: Commit**

```bash
git add features/devops/components/from-document/proposal-tree.tsx features/devops/components/from-document/proposal-node.tsx features/devops/components/from-document/from-document-tab.tsx
git commit -m "feat(devops-from-document): render streaming proposal tree"
```

---

### Task 12: Tree editierbar machen (Titel/Description + Delete + Add-Child)

**Files:**
- Modify: `features/devops/components/from-document/proposal-node.tsx`
- Modify: `features/devops/components/from-document/proposal-tree.tsx`

- [ ] **Step 1: ProposalNode mit Edit/Delete/Add-Child-Callbacks**

Erweitere `proposal-node.tsx` um Props:

```tsx
interface Props {
  kind: WorkItemKind;
  title: string;
  description?: string;
  children?: ReactNode;
  defaultOpen?: boolean;
  onEditTitle?: (v: string) => void;
  onEditDescription?: (v: string) => void;
  onDelete?: () => void;
  onAddChild?: () => void;
  canAddChild?: boolean;
}
```

Click-to-Edit für Title: `<input>`-Switch beim Klick auf Text, Blur/Enter speichert. Analog für Description (Textarea). Delete-Button (X-Icon rechts) ruft `onDelete`. Plus-Icon ruft `onAddChild`.

Konkret:

```tsx
"use client";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useState, ReactNode, useRef, useEffect } from "react";
import type { WorkItemKind } from "../../lib/proposal-schema";

const COLORS: Record<WorkItemKind, string> = {
  "Epic": "bg-purple-700",
  "Feature": "bg-indigo-600",
  "Requirement": "bg-blue-600",
  "Task": "bg-yellow-600",
  "Test Case": "bg-emerald-600",
};

interface Props {
  kind: WorkItemKind;
  title: string;
  description?: string;
  children?: ReactNode;
  defaultOpen?: boolean;
  onEditTitle?: (v: string) => void;
  onEditDescription?: (v: string) => void;
  onDelete?: () => void;
  onAddChild?: () => void;
  canAddChild?: boolean;
  extraFooter?: ReactNode;
}

export function ProposalNode(props: Props) {
  const [open, setOpen] = useState(props.defaultOpen ?? true);
  const [editingTitle, setEditingTitle] = useState(false);
  const [editingDesc, setEditingDesc] = useState(false);
  const [titleBuf, setTitleBuf] = useState(props.title);
  const [descBuf, setDescBuf] = useState(props.description ?? "");
  const titleRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setTitleBuf(props.title), [props.title]);
  useEffect(() => setDescBuf(props.description ?? ""), [props.description]);
  useEffect(() => { if (editingTitle) titleRef.current?.focus(); }, [editingTitle]);
  useEffect(() => { if (editingDesc) descRef.current?.focus(); }, [editingDesc]);

  const saveTitle = () => { setEditingTitle(false); if (titleBuf !== props.title) props.onEditTitle?.(titleBuf); };
  const saveDesc = () => { setEditingDesc(false); if (descBuf !== (props.description ?? "")) props.onEditDescription?.(descBuf); };

  return (
    <div className="border-l border-slate-700 pl-3 group">
      <div className="flex items-start gap-2 py-1">
        <button onClick={() => setOpen(!open)} className="mt-0.5 text-slate-500 hover:text-slate-300">
          {props.children ? (open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />) : <span className="inline-block h-4 w-4" />}
        </button>
        <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white ${COLORS[props.kind]}`}>{props.kind}</span>
        <div className="flex-1">
          {editingTitle ? (
            <input
              ref={titleRef}
              value={titleBuf}
              onChange={e => setTitleBuf(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={e => { if (e.key === "Enter") saveTitle(); if (e.key === "Escape") { setTitleBuf(props.title); setEditingTitle(false); } }}
              className="w-full bg-slate-800 border border-slate-600 rounded px-1 text-sm text-slate-100"
            />
          ) : (
            <div className="text-sm text-slate-100 cursor-text" onClick={() => setEditingTitle(true)}>{props.title || <em className="text-slate-500">Klicken zum Bearbeiten</em>}</div>
          )}
          {editingDesc ? (
            <textarea
              ref={descRef}
              value={descBuf}
              onChange={e => setDescBuf(e.target.value)}
              onBlur={saveDesc}
              className="w-full bg-slate-800 border border-slate-600 rounded px-1 text-xs text-slate-300 mt-1"
              rows={3}
            />
          ) : (
            <div className="text-xs text-slate-400 cursor-text" onClick={() => setEditingDesc(true)}>{props.description || <em className="text-slate-600">+ Beschreibung hinzufügen</em>}</div>
          )}
        </div>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {props.canAddChild && (
            <button onClick={props.onAddChild} title="Unterelement hinzufügen" className="text-slate-500 hover:text-cyan-400">
              <Plus className="h-4 w-4" />
            </button>
          )}
          {props.onDelete && (
            <button onClick={props.onDelete} title="Löschen" className="text-slate-500 hover:text-red-400">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      {open && props.children && <div className="ml-5">{props.children}</div>}
      {open && props.extraFooter && <div className="ml-5">{props.extraFooter}</div>}
    </div>
  );
}
```

- [ ] **Step 2: Tree mit Controlled-State**

`proposal-tree.tsx` wird zu einem Controlled-Component. Nimmt `proposal` + `onChange`-Callback:

```tsx
"use client";
import type { Proposal, Epic, Feature, Requirement, Task, TestCase } from "../../lib/proposal-schema";
import { ProposalNode } from "./proposal-node";
import { Button } from "@/shared/components/ui/button";
import { Plus } from "lucide-react";

interface Props {
  proposal: Proposal;
  onChange: (p: Proposal) => void;
}

const emptyEpic = (): Epic => ({ title: "Neues Epic", description: "", features: [] });
const emptyFeature = (): Feature => ({ title: "Neues Feature", description: "", requirements: [] });
const emptyReq = (): Requirement => ({ title: "Neues Requirement", description: "", tasks: [] });
const emptyTask = (): Task => ({ title: "Neuer Task", description: "", testCases: [] });
const emptyTC = (): TestCase => ({ title: "Neuer Test Case" });

export function ProposalTree({ proposal, onChange }: Props) {
  const epics = proposal.epics ?? [];
  const set = (next: Proposal) => onChange(next);

  return (
    <div className="space-y-1 rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">2. Vorschlag</h3>
        <Button size="sm" variant="outline" onClick={() => set({ epics: [...epics, emptyEpic()] })}>
          <Plus className="mr-1 h-3 w-3" /> Epic hinzufügen
        </Button>
      </div>

      {epics.map((epic, ei) => (
        <ProposalNode
          key={ei}
          kind="Epic"
          title={epic.title}
          description={epic.description}
          canAddChild
          onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, title: v } : e) })}
          onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, description: v } : e) })}
          onDelete={() => set({ epics: epics.filter((_, i) => i !== ei) })}
          onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: [...(e.features ?? []), emptyFeature()] } : e) })}
        >
          {(epic.features ?? []).map((feature, fi) => (
            <ProposalNode
              key={fi}
              kind="Feature"
              title={feature.title}
              description={feature.description}
              canAddChild
              onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, title: v } : f) } : e) })}
              onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, description: v } : f) } : e) })}
              onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.filter((_, j) => j !== fi) } : e) })}
              onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: [...(f.requirements ?? []), emptyReq()] } : f) } : e) })}
            >
              {(feature.requirements ?? []).map((req, ri) => (
                <ProposalNode
                  key={ri}
                  kind="Requirement"
                  title={req.title}
                  description={req.description}
                  canAddChild
                  onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, title: v } : r) } : f) } : e) })}
                  onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, description: v } : r) } : f) } : e) })}
                  onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.filter((_, k) => k !== ri) } : f) } : e) })}
                  onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: [...(r.tasks ?? []), emptyTask()] } : r) } : f) } : e) })}
                >
                  {(req.tasks ?? []).map((task, ti) => (
                    <ProposalNode
                      key={ti}
                      kind="Task"
                      title={task.title}
                      description={task.description}
                      canAddChild
                      onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, title: v } : t) } : r) } : f) } : e) })}
                      onEditDescription={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, description: v } : t) } : r) } : f) } : e) })}
                      onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.filter((_, l) => l !== ti) } : r) } : f) } : e) })}
                      onAddChild={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: [...(t.testCases ?? []), emptyTC()] } : t) } : r) } : f) } : e) })}
                    >
                      {(task.testCases ?? []).map((tc, tci) => (
                        <ProposalNode
                          key={tci}
                          kind="Test Case"
                          title={tc.title}
                          description={tc.expectedResult}
                          onEditTitle={(v) => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: t.testCases.map((c, m) => m === tci ? { ...c, title: v } : c) } : t) } : r) } : f) } : e) })}
                          onDelete={() => set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: t.testCases.filter((_, m) => m !== tci) } : t) } : r) } : f) } : e) })}
                        />
                      ))}
                    </ProposalNode>
                  ))}
                </ProposalNode>
              ))}
            </ProposalNode>
          ))}
        </ProposalNode>
      ))}
    </div>
  );
}
```

**Hinweis zur Codewiederholung:** Die verschachtelten Update-Pfade sind absichtlich explizit. Wenn das Feature sich setzt, kann das in Task 14 (Follow-up) auf eine Helper-Funktion `updateAtPath(proposal, path, mutate)` refactored werden. V1 bleibt YAGNI.

- [ ] **Step 3: Im Tab einbinden**

In `from-document-tab.tsx` ändern:

```tsx
const [proposal, setProposal] = useState<Proposal | null>(null);
// … im Reader-Loop: setProposal(parsed)
// im JSX:
{proposal && <ProposalTree proposal={proposal} onChange={setProposal} />}
```

- [ ] **Step 4: Manuell verifizieren**

Dev-Server, Upload generieren. Im generierten Tree:
- Titel klicken → editierbar, Enter speichert
- Description klicken → editierbar
- Hover über Zeile → Plus/Trash erscheinen
- Löschen eines Features entfernt es samt Sub-Tree
- Plus-Button fügt leeres Child hinzu
- "Epic hinzufügen"-Button ganz oben legt leeres Epic an

- [ ] **Step 5: Commit**

```bash
git add features/devops/components/from-document/proposal-node.tsx features/devops/components/from-document/proposal-tree.tsx features/devops/components/from-document/from-document-tab.tsx
git commit -m "feat(devops-from-document): editable proposal tree with add/delete/edit"
```

---

### Task 13: Test-Case-Editor (Steps + Expected Result)

**Files:**
- Create: `features/devops/components/from-document/test-case-editor.tsx`
- Modify: `features/devops/components/from-document/proposal-tree.tsx`

- [ ] **Step 1: Editor-Komponente**

```tsx
"use client";

import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Plus, Trash2 } from "lucide-react";
import type { TestCase, TestCaseStep } from "../../lib/proposal-schema";

interface Props {
  testCase: TestCase;
  onChange: (tc: TestCase) => void;
}

export function TestCaseEditor({ testCase, onChange }: Props) {
  const steps = testCase.steps ?? [];
  return (
    <div className="space-y-2 rounded bg-slate-900/40 p-2 ml-5 my-1">
      <div className="text-[10px] font-semibold uppercase text-slate-500">Steps</div>
      {steps.map((s, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="mt-2 text-xs text-slate-500 w-5">{i + 1}.</span>
          <Input
            value={s.step}
            onChange={e => onChange({ ...testCase, steps: steps.map((st, j) => j === i ? { ...st, step: e.target.value } : st) })}
            placeholder="Schritt"
            className="bg-slate-800 border-slate-700 text-slate-100 text-xs h-7"
          />
          <Input
            value={s.expected}
            onChange={e => onChange({ ...testCase, steps: steps.map((st, j) => j === i ? { ...st, expected: e.target.value } : st) })}
            placeholder="Erwartetes Verhalten"
            className="bg-slate-800 border-slate-700 text-slate-100 text-xs h-7"
          />
          <button onClick={() => onChange({ ...testCase, steps: steps.filter((_, j) => j !== i) })} className="mt-1 text-slate-500 hover:text-red-400">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onChange({ ...testCase, steps: [...steps, { step: "", expected: "" } as TestCaseStep] })}>
        <Plus className="mr-1 h-3 w-3" /> Schritt
      </Button>
      <div>
        <div className="mt-2 text-[10px] font-semibold uppercase text-slate-500">Expected Result</div>
        <Textarea
          value={testCase.expectedResult ?? ""}
          onChange={e => onChange({ ...testCase, expectedResult: e.target.value })}
          className="bg-slate-800 border-slate-700 text-slate-100 text-xs"
          rows={2}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: In Tree einbinden**

In `proposal-tree.tsx` die Test-Case-Node mit `extraFooter` ergänzen:

```tsx
<ProposalNode
  key={tci}
  kind="Test Case"
  title={tc.title}
  onEditTitle={/* … unverändert */}
  onDelete={/* … unverändert */}
  extraFooter={
    <TestCaseEditor
      testCase={tc}
      onChange={(updated) =>
        set({ epics: epics.map((e, i) => i === ei ? { ...e, features: e.features.map((f, j) => j === fi ? { ...f, requirements: f.requirements.map((r, k) => k === ri ? { ...r, tasks: r.tasks.map((t, l) => l === ti ? { ...t, testCases: t.testCases.map((c, m) => m === tci ? updated : c) } : t) } : r) } : f) } : e) })
      }
    />
  }
/>
```

- [ ] **Step 3: Manuell verifizieren**

Dev-Server, Upload generieren. Test Cases klicken: Steps-Felder + Expected-Result-Textarea erscheinen, Edits persistieren im State.

- [ ] **Step 4: Commit**

```bash
git add features/devops/components/from-document/test-case-editor.tsx features/devops/components/from-document/proposal-tree.tsx
git commit -m "feat(devops-from-document): test-case steps + expected-result editor"
```

---

### Task 14: Create-Endpoint (`POST /api/devops/from-document/create`)

**Files:**
- Create: `app/api/devops/from-document/create/route.ts`

- [ ] **Step 1: Route schreiben**

```ts
import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { ProposalSchema } from "@/features/devops/lib/proposal-schema";

export const runtime = "nodejs";
export const maxDuration = 600;

interface Body {
  projectId: string;
  areaPath: string;
  iterationPath: string;
  proposal: unknown;
}

function escapeXml(s: string) {
  return s.replace(/[<>&'"]/g, c => ({ "<":"&lt;",">":"&gt;","&":"&amp;","'":"&apos;","\"":"&quot;" }[c]!));
}

function stepsToXml(steps?: { step: string; expected: string }[], expectedResult?: string) {
  const items = (steps ?? []).map((s, i) => `
    <step id="${i + 2}" type="ValidateStep">
      <parameterizedString isformatted="true">${escapeXml(s.step)}</parameterizedString>
      <parameterizedString isformatted="true">${escapeXml(s.expected)}</parameterizedString>
      <description/>
    </step>`).join("");
  return `<steps id="0" last="${(steps?.length ?? 0) + 1}">${items}</steps>`;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const tile = await requireTileAccess("devops");
  if (!tile.ok) return new Response("Forbidden", { status: 403 });

  const body = (await req.json()) as Body;
  const parsed = ProposalSchema.safeParse(body.proposal);
  if (!parsed.success) return new Response("Invalid proposal", { status: 400 });

  const svc = await getDevOpsService(session);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

      let created = 0;
      const successes: number[] = [];
      const failures: { title: string; error: string }[] = [];

      const total = parsed.data.epics.reduce((s, e) =>
        s + 1 +
        e.features.reduce((s2, f) =>
          s2 + 1 +
          f.requirements.reduce((s3, r) =>
            s3 + 1 +
            r.tasks.reduce((s4, t) => s4 + 1 + (t.testCases?.length ?? 0), 0), 0), 0), 0);

      const commonFields = {
        "System.AreaPath": body.areaPath,
        "System.IterationPath": body.iterationPath,
        "System.State": "Proposed",
      };

      async function createOne(type: string, title: string, description: string, parentId?: number, extra: Record<string, unknown> = {}): Promise<number | null> {
        try {
          const wi = await svc.createWorkItem(body.projectId, type, {
            "System.Title": title,
            "System.Description": description.replace(/\n/g, "<br/>"),
            ...commonFields,
            ...extra,
          }, parentId);
          created++;
          successes.push(wi.id);
          send({ type: "progress", created, total, currentTitle: title });
          return wi.id;
        } catch (e) {
          failures.push({ title, error: (e as Error).message });
          return null;
        }
      }

      // Concurrency-Limit pro Epics
      const pool = async <T>(items: T[], limit: number, fn: (t: T) => Promise<void>) => {
        const queue = [...items];
        await Promise.all(Array(Math.min(limit, queue.length)).fill(0).map(async () => {
          while (queue.length) { const next = queue.shift(); if (next) await fn(next); }
        }));
      };

      await pool(parsed.data.epics, 3, async (epic) => {
        const epicId = await createOne("Epic", epic.title, epic.description);
        if (!epicId) return;
        for (const feature of epic.features) {
          const featureId = await createOne("Feature", feature.title, feature.description, epicId);
          if (!featureId) continue;
          for (const req of feature.requirements) {
            const reqId = await createOne("Requirement", req.title, req.description, featureId);
            if (!reqId) continue;
            for (const task of req.tasks) {
              const taskId = await createOne("Task", task.title, task.description, reqId);
              if (!taskId) continue;
              for (const tc of task.testCases ?? []) {
                const steps = stepsToXml(tc.steps, tc.expectedResult);
                const tcId = await createOne("Test Case", tc.title, "", undefined, {
                  "Microsoft.VSTS.TCM.Steps": steps,
                });
                if (tcId) {
                  try {
                    await svc.linkWorkItems(taskId, tcId, "Microsoft.VSTS.Common.TestedBy-Forward", body.projectId);
                  } catch (e) {
                    failures.push({ title: `Link ${task.title} → ${tc.title}`, error: (e as Error).message });
                  }
                }
              }
            }
          }
        }
      });

      send({ type: "done", successes, failures });
      controller.close();
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
```

- [ ] **Step 2: Manuell verifizieren**

Erst Task 15 implementieren (UI-Teil), dann End-to-End testen. Alternativ cURL mit fixtem Proposal-JSON gegen den Endpoint (Session-Cookie nötig).

- [ ] **Step 3: Commit**

```bash
git add app/api/devops/from-document/create/route.ts
git commit -m "feat(devops-from-document): add create endpoint with streaming progress"
```

---

### Task 15: Create-Action-Block (Summary + Create-Button + Progress-Live)

**Files:**
- Create: `features/devops/components/from-document/create-action-block.tsx`
- Modify: `features/devops/components/from-document/from-document-tab.tsx`

- [ ] **Step 1: Summary/Action-Komponente**

```tsx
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
        const evt = JSON.parse(line);
        if (evt.type === "progress") setProgress({ created: evt.created, total: evt.total, current: evt.currentTitle });
        if (evt.type === "done") setResult({ successes: evt.successes, failures: evt.failures });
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
```

- [ ] **Step 2: In Tab einbinden**

`from-document-tab.tsx` erhält eine Referenz auf `config` (von der Upload-Block-Generate-Aktion) und reicht an `CreateActionBlock`:

```tsx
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
```

Zusätzlich `projects` im Tab laden (analog zu Upload-Block — einfach `fetch("/api/devops/projects")` im `useEffect`).

- [ ] **Step 3: End-to-End manuell verifizieren**

Dev-Server, Test-Spec hochladen (z.B. 1-seitige MD mit "Epic: X, Feature: Y, Requirement: Z, Task: A, Test Case: B"), generieren, leicht editieren, "In DevOps anlegen". In Azure DevOps prüfen: Work Items sind angelegt mit korrekter Hierarchie, Area, Iteration, State "Proposed". Test Case per "Tested By" zum Task verlinkt, Steps in der Test-Case-Detail-View sichtbar.

- [ ] **Step 4: Commit**

```bash
git add features/devops/components/from-document/create-action-block.tsx features/devops/components/from-document/from-document-tab.tsx
git commit -m "feat(devops-from-document): create action block with live progress + error details"
```

---

### Task 16: Feature-Dokumentation

**Files:**
- Create: `docs/features/devops-from-document.md`

- [ ] **Step 1: Feature-Doc schreiben**

Struktur:
- Feature-Beschreibung (Kurz, wer macht was)
- User-Flow (Screenshot-Placeholder OK, mit TODO-Kommentar)
- API-Endpoints (`POST /api/devops/from-document/analyze`, `POST /api/devops/from-document/create`, `GET /api/devops/areas`, `GET /api/devops/iterations`) mit Request/Response-Beispielen
- Env-Vars (`AZURE_FOUNDRY_CLAUDE_ENDPOINT/DEPLOYMENT/API_KEY`, `DEVOPS_PROPOSAL_MODEL`)
- Supported Formats + Limits
- Troubleshooting (häufige Fehler: "No readable content", Extraction skipped, Claude-Fallback auf gpt-4o)
- Bekannte Einschränkungen: ephemeral, kein Rollback, 1 Area pro Upload, keine Re-Generate

- [ ] **Step 2: Commit**

```bash
git add docs/features/devops-from-document.md
git commit -m "docs(devops-from-document): add feature documentation"
```

---

### Task 17: Obsidian-Projekt-Update + Zeiterfassung (Session-Ende)

**Files außerhalb Repo:** Obsidian Vault

- [ ] **Step 1: Feature in `02 Projekte/Solution Nexus/` (oder passendem Projekt-Ordner) ergänzen**

Neue Feature-Datei `DevOps From Document.md` anlegen mit Kurzbeschreibung + Link zum Spec + Link zum Plan. In der Projekt-Übersicht verlinken.

- [ ] **Step 2: Zeiterfassung in Daily Note `05 Daily Notes/2026-04-24.md` eintragen**

Kunden-Mapping `03 Bereiche/Zeiterfassung/Kunden-Mapping.md` für Solution Nexus nachschlagen, Eintrag mit Dauer, Projekt, Kunde, AP, Leistungsart, ONS, Buchungstext (`#<Branchnummer falls vorhanden>: DevOps From Document — Feature-Spec + Implementierung`), interne Notiz ergänzen.

---

### Task 18: Push & PR

**Files:** keine

- [ ] **Step 1: Push**

```bash
git push -u origin feature/devops-from-document
```

- [ ] **Step 2: PR erstellen**

```bash
gh pr create --title "feat(devops): Work Items aus Dokument anlegen" --body "$(cat <<'EOF'
## Summary
- Drittes Top-Level-Tab im DevOps-Dashboard: Multi-File-Upload → KI-Proposal → Anlage in existierendem DevOps-Projekt
- Hierarchie: Epic → Feature → Requirement → Task → Test Case
- Streaming via Vercel AI SDK (`streamObject`), Default-Model Claude Sonnet 4.6 über Azure Foundry (Fallback gpt-4o)
- Editierbare Proposal-Tree (Title/Description inline, Delete, Add-Child, Test-Case-Steps)
- Parallele Anlage in DevOps mit Concurrency-Limit pro Epic, Teilfehler-Toleranz

## Test plan
- [ ] `/devops` öffnet mit zwei Tabs, Copy-Tab unverändert
- [ ] From-Document-Tab: Multi-Upload + Project/Area/Iteration + Toggle "nur Titel"
- [ ] "Vorschlag generieren" startet Streaming, Tree füllt sich live
- [ ] Inline-Edit: Title/Description, Delete, Plus, Epic-hinzufügen
- [ ] Test-Case-Editor (Steps + Expected Result)
- [ ] "In DevOps anlegen" → Progress-Balken, Work Items tauchen in DevOps auf, korrekte Hierarchie + Area + Iteration + State
- [ ] Test Cases per "Tested By" am Task verlinkt, Steps in Test-Case-Detail sichtbar
- [ ] Claude-Fallback auf gpt-4o wenn Foundry-Claude-Env leer
EOF
)"
```

- [ ] **Step 3: Post-Merge Prod-Deploy nicht vergessen**

Nach Merge in main (per memory-Regel: Prod direkt mitdeployen):

```bash
gh workflow run deploy.yml -f environment=production
```

---

## Self-Review (done)

- **Spec coverage:** Alle Abschnitte der Spec (UI, Komponenten, APIs, Streaming, Erstellung, Auth, Edge Cases) sind in Tasks 1-17 adressiert. Feature-Doc in Task 16.
- **Placeholder-Scan:** Kein TBD/TODO in Code-Blöcken; Feature-Doc-Inhalte (Task 16) sind stichpunktartig skizziert, aber die Felder sind benannt und vom Engineer direkt auszufüllen.
- **Type-Konsistenz:** `Proposal`, `Epic`, `Feature`, `Requirement`, `Task`, `TestCase`, `TestCaseStep`, `WorkItemKind` aus Task 2 werden konsistent in Tasks 4, 10, 11, 12, 13, 14, 15 verwendet. `UploadConfig` konsistent zwischen Tasks 9 und 15. API-Contract (`/analyze`, `/create`, `/areas`, `/iterations`) zwischen Server- und Client-Tasks identisch.
- **Known-risk:** `useObject` aus AI SDK unterstützt FormData nicht nativ — Task 10 dokumentiert expliziten manuellen Reader-Ansatz als Fallback. `linkWorkItems`-Signatur in Task 6 muss zum bestehenden `AzureDevOpsService` passen (falls `get`/`patch` nicht so heißen, anpassen — Engineer prüft bestehenden Service-Stil vor Implementation).
