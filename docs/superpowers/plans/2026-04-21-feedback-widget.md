# Feedback Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In-App Footer-Link, der einen Dialog öffnet, in dem eingeloggte User Bugs / Feature-Wünsche mit optionalem Screenshot melden können; Submit legt ein GHE-Issue in `RSM-Digital-Solutions/RSM-Solution-Nexus` an.

**Architecture:** Dediziertes `features/feedback/`-Modul mit Client-Komponenten (Dialog, Button, Screenshot-Upload), Console-Buffer-Provider für Log-Capture, und einem Multipart-API-Endpoint, der Screenshot via Octokit in den `main`-Branch committet und dann ein Issue mit vorgerenderter Markdown-Body und Labels anlegt. Footer wird serverseitig in `[locale]/layout.tsx` gerendert und nur bei aktiver Session sichtbar.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Radix UI (`Dialog`, `Tabs`), `octokit` (via bestehenden `githubService`), `next-intl`, Tailwind CSS v4, Azure SQL (nicht betroffen).

**Spec:** [docs/superpowers/specs/2026-04-21-feedback-widget-design.md](../specs/2026-04-21-feedback-widget-design.md)

**Verification:** Projekt hat keine Test-Suite (siehe `CLAUDE.md`). Verifikation erfolgt per TypeScript-Build (`npx tsc --noEmit`) und manuellem Dev-Server-Test am Ende jedes Tasks. Commits sind atomar, aber jeder Task liefert isoliert übersetzbares Ergebnis.

---

## Task 0: Branch & Worktree Setup

**Files:** keine — Git-State

Memory-Regel: Jede Claude-Session arbeitet in eigenem Worktree neben dem Hauptrepo.

- [ ] **Step 1: Status prüfen**

```bash
cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App"
git status
git branch --show-current
git fetch origin
```

Expected: `main`, working tree clean.

- [ ] **Step 2: Worktree + Branch anlegen**

```bash
git worktree add ../Nexus-App-feedback-widget -b feature/feedback-widget origin/main
```

Expected: `Preparing worktree (new branch 'feature/feedback-widget')` + `HEAD is now at <sha> ...`

- [ ] **Step 3: In den Worktree wechseln**

```bash
cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App-feedback-widget"
git branch --show-current
```

Expected: `feature/feedback-widget`

Wichtig: Alle folgenden Schritte (`npx tsc`, `git add/commit`, `npm run dev`) laufen in diesem Worktree-Pfad.

- [ ] **Step 4: Spec + Plan aus Hauptrepo in den Worktree übernehmen und committen**

```bash
mkdir -p docs/superpowers/specs docs/superpowers/plans
cp "../Nexus-App/docs/superpowers/specs/2026-04-21-feedback-widget-design.md" docs/superpowers/specs/
cp "../Nexus-App/docs/superpowers/plans/2026-04-21-feedback-widget.md" docs/superpowers/plans/
git add docs/superpowers/specs/2026-04-21-feedback-widget-design.md docs/superpowers/plans/2026-04-21-feedback-widget.md
git commit -m "docs(feedback): spec + implementation plan"
```

Expected: Commit angelegt, 2 Dateien hinzugefügt.

- [ ] **Step 5: Hauptrepo aufräumen (Spec + Plan waren dort nur temporär)**

```bash
cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App"
rm docs/superpowers/specs/2026-04-21-feedback-widget-design.md
rm docs/superpowers/plans/2026-04-21-feedback-widget.md
cd "c:/Users/37761/Desktop/Entwicklung/Digital-Solutions/RSM-Solution Nexus/Nexus-App-feedback-widget"
```

Expected: Dateien im Hauptrepo weg; aktuelles Arbeitsverzeichnis wieder Worktree.

---

## Task 1: Types & Shared Shape

**Files:**
- Create: `features/feedback/lib/types.ts`

- [ ] **Step 1: Type-Datei anlegen**

```ts
// features/feedback/lib/types.ts
export type FeedbackType = "bug" | "feature";

export interface ConsoleEntry {
  ts: number;
  level: "log" | "warn" | "error" | "info";
  args: string[];
}

export interface FeedbackContext {
  url: string;
  pathname: string;
  locale: "de" | "en";
  viewport: { w: number; h: number };
  userAgent: string;
  timestamp: string;
  consoleLogs: ConsoleEntry[];
}

export interface FeedbackPayload {
  type: FeedbackType;
  title: string;
  whatBroke?: string;
  expected?: string;
  description?: string;
  context: FeedbackContext;
}

export interface FeedbackSuccessResponse {
  issueUrl: string;
  issueNumber: number;
}

export interface FeedbackErrorResponse {
  error: string;
}

export const FEEDBACK_MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const FEEDBACK_ACCEPTED_MIME = ["image/png", "image/jpeg", "image/webp"] as const;
export const FEEDBACK_TITLE_MIN = 5;
export const FEEDBACK_TITLE_MAX = 120;
export const FEEDBACK_DESC_MIN = 10;
export const FEEDBACK_CONSOLE_BUFFER_SIZE = 50;
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/feedback/lib/types.ts
git commit -m "feat(feedback): shared types for feedback widget"
```

---

## Task 2: Console Buffer Provider

**Files:**
- Create: `features/feedback/lib/console-buffer.tsx`

- [ ] **Step 1: Provider + Hook anlegen**

```tsx
// features/feedback/lib/console-buffer.tsx
"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import type { ConsoleEntry } from "./types";
import { FEEDBACK_CONSOLE_BUFFER_SIZE } from "./types";

type BufferRef = { current: ConsoleEntry[] };

const ConsoleBufferContext = createContext<BufferRef | null>(null);

function safeStringify(arg: unknown): string {
  if (typeof arg === "string") return arg.slice(0, 500);
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`.slice(0, 500);
  try {
    const seen = new WeakSet<object>();
    const json = JSON.stringify(arg, (_k, v) => {
      if (typeof v === "object" && v !== null) {
        if (seen.has(v)) return "[Circular]";
        seen.add(v);
      }
      return v;
    });
    return (json ?? String(arg)).slice(0, 500);
  } catch {
    return String(arg).slice(0, 500);
  }
}

export function ConsoleBufferProvider({ children }: { children: ReactNode }) {
  const bufferRef = useRef<ConsoleEntry[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const levels = ["log", "warn", "error", "info"] as const;
    const originals = {} as Record<(typeof levels)[number], (...args: unknown[]) => void>;

    for (const level of levels) {
      originals[level] = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        originals[level](...args);
        const entry: ConsoleEntry = {
          ts: Date.now(),
          level,
          args: args.map(safeStringify),
        };
        bufferRef.current.push(entry);
        if (bufferRef.current.length > FEEDBACK_CONSOLE_BUFFER_SIZE) {
          bufferRef.current.shift();
        }
      };
    }

    return () => {
      for (const level of levels) {
        console[level] = originals[level];
      }
    };
  }, []);

  return (
    <ConsoleBufferContext.Provider value={bufferRef}>
      {children}
    </ConsoleBufferContext.Provider>
  );
}

export function useConsoleBuffer(): () => ConsoleEntry[] {
  const ref = useContext(ConsoleBufferContext);
  return () => (ref ? [...ref.current] : []);
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/feedback/lib/console-buffer.tsx
git commit -m "feat(feedback): console buffer provider with 50-entry ring"
```

---

## Task 3: Context Collector

**Files:**
- Create: `features/feedback/lib/collect-context.ts`

- [ ] **Step 1: Helper anlegen**

```ts
// features/feedback/lib/collect-context.ts
import type { ConsoleEntry, FeedbackContext } from "./types";

export function collectContext(params: {
  locale: "de" | "en";
  consoleLogs: ConsoleEntry[];
}): FeedbackContext {
  if (typeof window === "undefined") {
    throw new Error("collectContext must run in the browser");
  }
  return {
    url: window.location.href,
    pathname: window.location.pathname,
    locale: params.locale,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    userAgent: navigator.userAgent,
    timestamp: new Date().toISOString(),
    consoleLogs: params.consoleLogs,
  };
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/feedback/lib/collect-context.ts
git commit -m "feat(feedback): browser context collector"
```

---

## Task 4: API Route — Issue-Creation

**Files:**
- Create: `app/api/feedback/github-issue/route.ts`

Vorbemerkung: Projekt nutzt `@/shared/lib/services/github-service` (exportiert `githubService` Singleton mit Octokit). Der `Octokit`-Client kann direkt geholt werden — wir brauchen aber `createOrUpdateFileContents` und `issues.create`. Wir bauen einen kleinen Wrapper direkt im Route-Handler via eigenem `Octokit`-Setup (gleiches Auth-Pattern wie im Service).

- [ ] **Step 1: Route-Datei anlegen**

```ts
// app/api/feedback/github-issue/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { Octokit } from "octokit";
import { randomUUID } from "crypto";
import type {
  FeedbackContext,
  FeedbackType,
  ConsoleEntry,
} from "@/features/feedback/lib/types";
import {
  FEEDBACK_ACCEPTED_MIME,
  FEEDBACK_DESC_MIN,
  FEEDBACK_MAX_SCREENSHOT_BYTES,
  FEEDBACK_TITLE_MAX,
  FEEDBACK_TITLE_MIN,
} from "@/features/feedback/lib/types";

export const runtime = "nodejs";

const DEFAULT_REPO = "RSM-Digital-Solutions/RSM-Solution-Nexus";

function getOctokit(): Octokit {
  const token = process.env.GITHUB_TOKEN || process.env.AUTH_GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN not configured");
  const opts: { auth: string; baseUrl?: string } = { auth: token };
  if (process.env.AUTH_GITHUB_ENTERPRISE_URL) {
    opts.baseUrl = `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/api/v3`;
  }
  return new Octokit(opts);
}

function getRepo(): { owner: string; repo: string; rawBase: string } {
  const fullName = (process.env.FEEDBACK_GITHUB_REPO || DEFAULT_REPO).trim();
  const [owner, repo] = fullName.split("/");
  if (!owner || !repo) {
    throw new Error(`Invalid FEEDBACK_GITHUB_REPO: ${fullName}`);
  }
  const base = process.env.AUTH_GITHUB_ENTERPRISE_URL?.replace(/\/$/, "") || "https://github.com";
  return { owner, repo, rawBase: `${base}/${owner}/${repo}/raw/main` };
}

function extFromMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  throw new Error(`Unsupported mime: ${mime}`);
}

function monthSegment(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatConsoleLogs(entries: ConsoleEntry[]): string {
  if (!entries.length) return "_Keine Console-Einträge erfasst._";
  const lines = entries.map((e) => {
    const ts = new Date(e.ts).toISOString();
    return `[${ts}] ${e.level}: ${e.args.join(" ")}`;
  });
  return ["```", ...lines, "```"].join("\n");
}

function buildIssueBody(params: {
  type: FeedbackType;
  whatBroke?: string;
  expected?: string;
  description?: string;
  userName: string;
  userEmail: string;
  context: FeedbackContext;
  screenshotRawUrl: string | null;
}): string {
  const { type, whatBroke, expected, description, userName, userEmail, context, screenshotRawUrl } = params;
  const parts: string[] = [];
  parts.push(`> Gemeldet von **${userName}** (<${userEmail}>) am ${context.timestamp}`);
  parts.push("");
  if (type === "bug") {
    parts.push("## Was funktioniert nicht?");
    parts.push(whatBroke ?? "");
    parts.push("");
    parts.push("## Was hast du erwartet?");
    parts.push(expected ?? "");
    parts.push("");
  } else {
    parts.push("## Beschreibung");
    parts.push(description ?? "");
    parts.push("");
  }
  if (screenshotRawUrl) {
    parts.push("## Screenshot");
    parts.push(`![Screenshot](${screenshotRawUrl})`);
    parts.push("");
  }
  parts.push("<details>");
  parts.push("<summary>Technischer Kontext</summary>");
  parts.push("");
  parts.push(`- **URL:** ${context.url}`);
  parts.push(`- **Locale:** ${context.locale}`);
  parts.push(`- **Viewport:** ${context.viewport.w}×${context.viewport.h}`);
  parts.push(`- **User-Agent:** ${context.userAgent}`);
  parts.push(`- **Timestamp:** ${context.timestamp}`);
  parts.push("");
  parts.push("### Letzte Console-Logs");
  parts.push(formatConsoleLogs(context.consoleLogs));
  parts.push("");
  parts.push("</details>");
  parts.push("");
  parts.push("---");
  parts.push("_Automatisch erstellt via Feedback-Widget._");
  return parts.join("\n");
}

function formatTitle(type: FeedbackType, title: string): string {
  const prefix = type === "bug" ? "[Bug]" : "[Feature]";
  return `${prefix} ${title}`.slice(0, 200);
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const form = await req.formData();
    const type = String(form.get("type") || "") as FeedbackType;
    const title = String(form.get("title") || "").trim();
    const whatBroke = form.get("whatBroke") ? String(form.get("whatBroke")).trim() : undefined;
    const expected = form.get("expected") ? String(form.get("expected")).trim() : undefined;
    const description = form.get("description") ? String(form.get("description")).trim() : undefined;
    const contextRaw = String(form.get("context") || "");
    const screenshot = form.get("screenshot");

    if (type !== "bug" && type !== "feature") {
      return NextResponse.json({ error: "Invalid type" }, { status: 400 });
    }
    if (title.length < FEEDBACK_TITLE_MIN || title.length > FEEDBACK_TITLE_MAX) {
      return NextResponse.json({ error: "Invalid title length" }, { status: 400 });
    }
    if (type === "bug") {
      if (!whatBroke || whatBroke.length < FEEDBACK_DESC_MIN) {
        return NextResponse.json({ error: "whatBroke too short" }, { status: 400 });
      }
      if (!expected || expected.length < FEEDBACK_DESC_MIN) {
        return NextResponse.json({ error: "expected too short" }, { status: 400 });
      }
    } else {
      if (!description || description.length < FEEDBACK_DESC_MIN) {
        return NextResponse.json({ error: "description too short" }, { status: 400 });
      }
    }

    let context: FeedbackContext;
    try {
      context = JSON.parse(contextRaw);
    } catch {
      return NextResponse.json({ error: "Invalid context JSON" }, { status: 400 });
    }

    const octokit = getOctokit();
    const { owner, repo, rawBase } = getRepo();

    let screenshotRawUrl: string | null = null;
    if (screenshot && screenshot instanceof File && screenshot.size > 0) {
      if (screenshot.size > FEEDBACK_MAX_SCREENSHOT_BYTES) {
        return NextResponse.json({ error: "Screenshot too large" }, { status: 400 });
      }
      if (!FEEDBACK_ACCEPTED_MIME.includes(screenshot.type as (typeof FEEDBACK_ACCEPTED_MIME)[number])) {
        return NextResponse.json({ error: "Unsupported screenshot type" }, { status: 400 });
      }
      const ext = extFromMime(screenshot.type);
      const path = `.feedback-attachments/${monthSegment()}/${randomUUID()}.${ext}`;
      const buf = Buffer.from(await screenshot.arrayBuffer());
      await octokit.rest.repos.createOrUpdateFileContents({
        owner,
        repo,
        path,
        message: `feedback: attach screenshot for upcoming issue`,
        content: buf.toString("base64"),
        branch: "main",
      });
      screenshotRawUrl = `${rawBase}/${path}`;
    }

    const body = buildIssueBody({
      type,
      whatBroke,
      expected,
      description,
      userName: session.user.name || "Unbekannter Nutzer",
      userEmail: session.user.email || "unknown@unknown",
      context,
      screenshotRawUrl,
    });

    const { data: issue } = await octokit.rest.issues.create({
      owner,
      repo,
      title: formatTitle(type, title),
      body,
      labels: ["user-feedback", type === "bug" ? "bug" : "feature-request"],
    });

    return NextResponse.json({ issueUrl: issue.html_url, issueNumber: issue.number });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[feedback/github-issue] failed:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add app/api/feedback/github-issue/route.ts
git commit -m "feat(feedback): API route that creates GHE issues with screenshot"
```

---

## Task 5: Screenshot Upload Component

**Files:**
- Create: `features/feedback/components/screenshot-upload.tsx`

- [ ] **Step 1: Komponente anlegen**

```tsx
// features/feedback/components/screenshot-upload.tsx
"use client";

import { useRef, useState, type DragEvent } from "react";
import { XIcon, UploadIcon } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  FEEDBACK_ACCEPTED_MIME,
  FEEDBACK_MAX_SCREENSHOT_BYTES,
} from "../lib/types";

interface Props {
  value: File | null;
  onChange: (file: File | null) => void;
  onError: (msg: string) => void;
  labels: {
    label: string;
    dropHint: string;
    remove: string;
    tooLarge: string;
    wrongType: string;
  };
}

export function ScreenshotUpload({ value, onChange, onError, labels }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const preview = value ? URL.createObjectURL(value) : null;

  function accept(file: File) {
    if (!FEEDBACK_ACCEPTED_MIME.includes(file.type as (typeof FEEDBACK_ACCEPTED_MIME)[number])) {
      onError(labels.wrongType);
      return;
    }
    if (file.size > FEEDBACK_MAX_SCREENSHOT_BYTES) {
      onError(labels.tooLarge);
      return;
    }
    onChange(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) accept(file);
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm text-neutral-300">{labels.label}</label>
      {preview ? (
        <div className="relative inline-block rounded-lg border border-[#2d3136] bg-[#1a1d21] p-2">
          <img src={preview} alt="Screenshot preview" className="max-h-48 rounded" />
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={labels.remove}
            className="absolute -right-2 -top-2 rounded-full bg-red-600 p-1 text-white hover:bg-red-500"
          >
            <XIcon className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-sm text-neutral-400 transition-colors",
            dragActive
              ? "border-blue-500 bg-blue-500/10"
              : "border-[#2d3136] bg-[#1a1d21] hover:border-[#3d4146]"
          )}
        >
          <UploadIcon className="h-5 w-5" />
          <span>{labels.dropHint}</span>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={FEEDBACK_ACCEPTED_MIME.join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) accept(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/feedback/components/screenshot-upload.tsx
git commit -m "feat(feedback): screenshot upload component with drag-drop"
```

---

## Task 6: Feedback Dialog

**Files:**
- Create: `features/feedback/components/feedback-dialog.tsx`

- [ ] **Step 1: Dialog-Komponente anlegen**

```tsx
// features/feedback/components/feedback-dialog.tsx
"use client";

import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLinkIcon, AlertCircleIcon, CheckCircle2Icon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/shared/components/ui/tabs";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { useConsoleBuffer } from "../lib/console-buffer";
import { collectContext } from "../lib/collect-context";
import {
  FEEDBACK_DESC_MIN,
  FEEDBACK_TITLE_MAX,
  FEEDBACK_TITLE_MIN,
  type FeedbackSuccessResponse,
  type FeedbackType,
} from "../lib/types";
import { ScreenshotUpload } from "./screenshot-upload";

type State =
  | { phase: "idle" }
  | { phase: "submitting" }
  | { phase: "success"; issueUrl: string; issueNumber: number }
  | { phase: "error"; message: string };

function isValid(params: {
  type: FeedbackType;
  title: string;
  whatBroke: string;
  expected: string;
  description: string;
}): boolean {
  const { type, title, whatBroke, expected, description } = params;
  if (title.trim().length < FEEDBACK_TITLE_MIN || title.length > FEEDBACK_TITLE_MAX) return false;
  if (type === "bug") {
    return whatBroke.trim().length >= FEEDBACK_DESC_MIN && expected.trim().length >= FEEDBACK_DESC_MIN;
  }
  return description.trim().length >= FEEDBACK_DESC_MIN;
}

export function FeedbackDialog({ children }: { children: ReactNode }) {
  const t = useTranslations("feedback");
  const locale = useLocale() as "de" | "en";
  const getBuffer = useConsoleBuffer();

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>("bug");
  const [title, setTitle] = useState("");
  const [whatBroke, setWhatBroke] = useState("");
  const [expected, setExpected] = useState("");
  const [description, setDescription] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [state, setState] = useState<State>({ phase: "idle" });
  const [clientError, setClientError] = useState<string | null>(null);

  function resetForm() {
    setType("bug");
    setTitle("");
    setWhatBroke("");
    setExpected("");
    setDescription("");
    setScreenshot(null);
    setState({ phase: "idle" });
    setClientError(null);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setTimeout(resetForm, 150);
    }
  }

  async function handleSubmit() {
    setClientError(null);
    if (!isValid({ type, title, whatBroke, expected, description })) {
      setClientError(t("validation.incomplete"));
      return;
    }
    setState({ phase: "submitting" });

    const context = collectContext({ locale, consoleLogs: getBuffer() });
    const form = new FormData();
    form.set("type", type);
    form.set("title", title.trim());
    if (type === "bug") {
      form.set("whatBroke", whatBroke.trim());
      form.set("expected", expected.trim());
    } else {
      form.set("description", description.trim());
    }
    form.set("context", JSON.stringify(context));
    if (screenshot) form.set("screenshot", screenshot);

    try {
      const res = await fetch("/api/feedback/github-issue", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setState({ phase: "error", message: data.error || `HTTP ${res.status}` });
        return;
      }
      const ok = data as FeedbackSuccessResponse;
      setState({ phase: "success", issueUrl: ok.issueUrl, issueNumber: ok.issueNumber });
    } catch (err) {
      setState({
        phase: "error",
        message: err instanceof Error ? err.message : "Network error",
      });
    }
  }

  const submitting = state.phase === "submitting";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-xl bg-[#0B1120] text-neutral-100 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("dialog.title")}</DialogTitle>
        </DialogHeader>

        {state.phase === "success" ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CheckCircle2Icon className="h-10 w-10 text-green-500" />
            <h3 className="text-lg font-semibold">{t("success.title")}</h3>
            <p className="text-sm text-neutral-300">
              {t("success.body", { n: state.issueNumber })}
            </p>
            <a
              href={state.issueUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-blue-400 hover:underline"
            >
              {t("success.link")} <ExternalLinkIcon className="h-3 w-3" />
            </a>
            <Button variant="outline" onClick={() => handleOpenChange(false)}>
              {t("close")}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Tabs value={type} onValueChange={(v) => setType(v as FeedbackType)}>
              <TabsList>
                <TabsTrigger value="bug">{t("type.bug")}</TabsTrigger>
                <TabsTrigger value="feature">{t("type.feature")}</TabsTrigger>
              </TabsList>

              <TabsContent value="bug" className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="fb-title">{t("field.title")}</Label>
                  <Input
                    id="fb-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={FEEDBACK_TITLE_MAX}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fb-broken">{t("field.whatBroke")}</Label>
                  <Textarea
                    id="fb-broken"
                    value={whatBroke}
                    onChange={(e) => setWhatBroke(e.target.value)}
                    rows={3}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fb-expected">{t("field.expected")}</Label>
                  <Textarea
                    id="fb-expected"
                    value={expected}
                    onChange={(e) => setExpected(e.target.value)}
                    rows={2}
                    disabled={submitting}
                  />
                </div>
              </TabsContent>

              <TabsContent value="feature" className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="fb-title-2">{t("field.title")}</Label>
                  <Input
                    id="fb-title-2"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={FEEDBACK_TITLE_MAX}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fb-desc">{t("field.description")}</Label>
                  <Textarea
                    id="fb-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={4}
                    disabled={submitting}
                  />
                </div>
              </TabsContent>
            </Tabs>

            <ScreenshotUpload
              value={screenshot}
              onChange={setScreenshot}
              onError={(m) => setClientError(m)}
              labels={{
                label: t("screenshot.label"),
                dropHint: t("screenshot.dropHint"),
                remove: t("screenshot.remove"),
                tooLarge: t("screenshot.tooLarge"),
                wrongType: t("screenshot.wrongType"),
              }}
            />

            <details className="rounded border border-[#2d3136] bg-[#1a1d21] p-3 text-xs text-neutral-400">
              <summary className="cursor-pointer">{t("context.label")}</summary>
              <p className="mt-2">{t("context.privacy")}</p>
            </details>

            {clientError && (
              <div className="flex items-center gap-2 rounded border border-red-700 bg-red-950/50 p-2 text-sm text-red-300">
                <AlertCircleIcon className="h-4 w-4" />
                {clientError}
              </div>
            )}
            {state.phase === "error" && (
              <div className="flex items-center gap-2 rounded border border-red-700 bg-red-950/50 p-2 text-sm text-red-300">
                <AlertCircleIcon className="h-4 w-4" />
                {t("error.prefix")}: {state.message}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={submitting}>
                {t("cancel")}
              </Button>
              <Button onClick={handleSubmit} disabled={submitting}>
                {submitting ? t("submitting") : t("submit")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler (i18n-Keys werden in Task 8 angelegt — falls TS über fehlende Keys meckert, kann der Build trotzdem durchlaufen, da next-intl Strings zur Laufzeit auflöst; ansonsten in Task 8 nachjustieren).

- [ ] **Step 3: Commit**

```bash
git add features/feedback/components/feedback-dialog.tsx
git commit -m "feat(feedback): dialog with bug/feature tabs and submit flow"
```

---

## Task 7: Feedback Button (Client-Trigger)

**Files:**
- Create: `features/feedback/components/feedback-button.tsx`

- [ ] **Step 1: Button anlegen**

```tsx
// features/feedback/components/feedback-button.tsx
"use client";

import { MessageSquareIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FeedbackDialog } from "./feedback-dialog";

export function FeedbackButton() {
  const t = useTranslations("feedback");
  return (
    <FeedbackDialog>
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-xs text-neutral-400 transition-colors hover:text-neutral-100"
      >
        <MessageSquareIcon className="h-3.5 w-3.5" />
        {t("footerLink")}
      </button>
    </FeedbackDialog>
  );
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/feedback/components/feedback-button.tsx
git commit -m "feat(feedback): footer button that opens the dialog"
```

---

## Task 8: Feedback Footer (Server, Session-Gated)

**Files:**
- Create: `features/feedback/components/feedback-footer.tsx`

- [ ] **Step 1: Footer anlegen**

```tsx
// features/feedback/components/feedback-footer.tsx
import { auth } from "@/auth";
import { FeedbackButton } from "./feedback-button";

export async function FeedbackFooter() {
  const session = await auth();
  if (!session?.user) return null;

  return (
    <footer className="mt-auto border-t border-[#2d3136] bg-[#0B1120] px-4 py-2 md:px-6">
      <div className="flex items-center justify-end">
        <FeedbackButton />
      </div>
    </footer>
  );
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add features/feedback/components/feedback-footer.tsx
git commit -m "feat(feedback): server footer gated on session"
```

---

## Task 9: i18n Strings (DE + EN)

**Files:**
- Modify: `messages/de.json`
- Modify: `messages/en.json`

- [ ] **Step 1: `messages/de.json` öffnen und `feedback`-Block ergänzen**

Finde die schließende `}` der obersten Ebene. Füge **vor** der schließenden `}` einen neuen Top-Level-Key ein (Komma an vorhergehender Zeile nicht vergessen):

```json
    "feedback": {
        "footerLink": "Feedback senden",
        "dialog": {
            "title": "Feedback"
        },
        "type": {
            "bug": "🐞 Bug",
            "feature": "✨ Feature-Wunsch"
        },
        "field": {
            "title": "Titel",
            "whatBroke": "Was funktioniert nicht?",
            "expected": "Was hast du erwartet?",
            "description": "Beschreibung"
        },
        "screenshot": {
            "label": "Screenshot (optional)",
            "dropHint": "Bild hier ablegen oder klicken",
            "remove": "Entfernen",
            "tooLarge": "Datei zu groß (max. 5 MB).",
            "wrongType": "Nur PNG, JPG oder WebP erlaubt."
        },
        "context": {
            "label": "Automatisch mitgesendet",
            "privacy": "Keine sensiblen Daten in die Konsole schreiben."
        },
        "validation": {
            "incomplete": "Bitte alle Pflichtfelder ausfüllen."
        },
        "submit": "Absenden",
        "submitting": "Wird gesendet...",
        "cancel": "Abbrechen",
        "close": "Schließen",
        "success": {
            "title": "Danke!",
            "body": "Dein Feedback wurde als Issue #{n} aufgenommen und wird schnellstmöglich bearbeitet.",
            "link": "Issue auf GitHub öffnen →"
        },
        "error": {
            "prefix": "Fehler"
        }
    }
```

- [ ] **Step 2: `messages/en.json` analog ergänzen**

```json
    "feedback": {
        "footerLink": "Send feedback",
        "dialog": {
            "title": "Feedback"
        },
        "type": {
            "bug": "🐞 Bug",
            "feature": "✨ Feature request"
        },
        "field": {
            "title": "Title",
            "whatBroke": "What isn't working?",
            "expected": "What did you expect?",
            "description": "Description"
        },
        "screenshot": {
            "label": "Screenshot (optional)",
            "dropHint": "Drop image or click",
            "remove": "Remove",
            "tooLarge": "File too large (max 5 MB).",
            "wrongType": "Only PNG, JPG or WebP allowed."
        },
        "context": {
            "label": "Sent automatically",
            "privacy": "Don't log sensitive data to the console."
        },
        "validation": {
            "incomplete": "Please fill in all required fields."
        },
        "submit": "Submit",
        "submitting": "Submitting...",
        "cancel": "Cancel",
        "close": "Close",
        "success": {
            "title": "Thanks!",
            "body": "Your feedback was captured as issue #{n} and will be handled as soon as possible.",
            "link": "Open issue on GitHub →"
        },
        "error": {
            "prefix": "Error"
        }
    }
```

- [ ] **Step 3: JSON-Validität prüfen**

```bash
node -e "JSON.parse(require('fs').readFileSync('messages/de.json','utf8')); JSON.parse(require('fs').readFileSync('messages/en.json','utf8')); console.log('ok')"
```

Expected: `ok`

- [ ] **Step 4: Commit**

```bash
git add messages/de.json messages/en.json
git commit -m "feat(feedback): i18n strings for feedback widget (de/en)"
```

---

## Task 10: Layout-Integration

**Files:**
- Modify: `app/[locale]/layout.tsx`

- [ ] **Step 1: Layout lesen und anpassen**

Aktueller Stand (Stand Plan-Erstellung):

```tsx
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { SessionProvider } from "next-auth/react";
import { AgentConfigProvider } from "@/shared/lib/context/agent-config-context";
import { TopBar } from "@/shared/components/top-bar";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as 'de' | 'en')) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <SessionProvider>
        <AgentConfigProvider>
          <div className="flex min-h-screen flex-col bg-[#0B1120]">
            <TopBar />
            <div className="flex flex-1 flex-col">{children}</div>
          </div>
        </AgentConfigProvider>
      </SessionProvider>
    </NextIntlClientProvider>
  );
}
```

Neue Version:

```tsx
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { SessionProvider } from "next-auth/react";
import { AgentConfigProvider } from "@/shared/lib/context/agent-config-context";
import { TopBar } from "@/shared/components/top-bar";
import { FeedbackFooter } from "@/features/feedback/components/feedback-footer";
import { ConsoleBufferProvider } from "@/features/feedback/lib/console-buffer";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as 'de' | 'en')) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <SessionProvider>
        <AgentConfigProvider>
          <ConsoleBufferProvider>
            <div className="flex min-h-screen flex-col bg-[#0B1120]">
              <TopBar />
              <div className="flex flex-1 flex-col">{children}</div>
              <FeedbackFooter />
            </div>
          </ConsoleBufferProvider>
        </AgentConfigProvider>
      </SessionProvider>
    </NextIntlClientProvider>
  );
}
```

- [ ] **Step 2: TypeScript-Build prüfen**

```bash
npx tsc --noEmit
```

Expected: kein Fehler.

- [ ] **Step 3: Commit**

```bash
git add app/[locale]/layout.tsx
git commit -m "feat(feedback): mount footer + console buffer in locale layout"
```

---

## Task 11: Manuelle Verifikation

**Files:** keine — manuelles Testen

- [ ] **Step 1: Env-Variable für lokales Testen prüfen**

Stelle sicher, dass `.env.local` folgende Variablen enthält (oder via Azure lokal verfügbar sind):
- `GITHUB_TOKEN` mit Repo-Scope auf `RSM-Digital-Solutions/RSM-Solution-Nexus`
- `AUTH_GITHUB_ENTERPRISE_URL=https://rsm-es-microsoft.ghe.com`

Für schnelles Smoke-Testen ohne GHE-Token kann temporär `FEEDBACK_GITHUB_REPO` auf ein eigenes Test-Repo auf github.com gesetzt werden — dann muss `AUTH_GITHUB_ENTERPRISE_URL` **nicht** gesetzt sein.

- [ ] **Step 2: Dev-Server starten**

```bash
npm run dev
```

Expected: Server lauscht auf `http://localhost:3000`.

- [ ] **Step 3: Login + Footer-Check**

1. `http://localhost:3000/de` öffnen → einloggen (Test-Account via `/api/auth/signin` falls `SKIP_AUTH=false`)
2. Footer ganz unten sichtbar mit `💬 Feedback senden`

- [ ] **Step 4: Bug-Flow**

1. Button klicken → Dialog öffnet mit Tab `Bug` aktiv
2. Titel: `Test Bug via Widget` (mind. 5 Zeichen)
3. Was funktioniert nicht: `Der Button X reagiert nicht auf Klicks`
4. Was hast du erwartet: `Klick sollte Modal öffnen`
5. Screenshot hochladen (z.B. aus `screenshots/`)
6. Vor Submit in DevTools-Console: `console.error("test log entry")` eingeben
7. Absenden klicken
8. Success-State erscheint mit Issue-Nummer + Link
9. Auf GHE prüfen: Issue existiert, Labels `user-feedback` + `bug`, Body hat Screenshot, Kontext-Details-Block, Console-Log enthält `"test log entry"`

- [ ] **Step 5: Feature-Flow**

1. Dialog erneut öffnen, Tab `Feature-Wunsch`
2. Titel + Beschreibung ausfüllen, kein Screenshot
3. Absenden → Issue in GHE prüft Labels `user-feedback` + `feature-request`, keine Screenshot-Sektion

- [ ] **Step 6: Validation**

1. Dialog öffnen, leerer Titel → Absenden → Client-Fehler „Bitte alle Pflichtfelder ausfüllen"
2. 6-MB-Datei hochladen → Client-Fehler „Datei zu groß"
3. PDF hochladen → Client-Fehler „Nur PNG, JPG oder WebP erlaubt"

- [ ] **Step 7: i18n**

`http://localhost:3000/en` öffnen → Footer-Link zeigt `Send feedback`, Dialog ist englisch.

- [ ] **Step 8: Error-Flow**

In DevTools Network: Offline-Modus aktivieren → Submit → Error-State mit Retry ("Absenden" wieder aktiv).

- [ ] **Step 9: Build prüfen**

```bash
npm run build
```

Expected: Build läuft ohne Fehler durch.

- [ ] **Step 10: Commit ggf. Fixes**

Falls im Test Bugs auftauchen: Fix machen, einzeln committen mit `fix(feedback): ...`

---

## Task 12: Push & PR

**Files:** keine — Git

- [ ] **Step 1: Push**

```bash
git push -u origin feature/feedback-widget
```

- [ ] **Step 2: PR anlegen**

```bash
gh pr create --title "feat(feedback): in-app feedback widget with GHE issue creation" --body "$(cat <<'EOF'
## Summary
- Footer-Link "Feedback senden" auf allen eingeloggten Seiten
- Dialog mit Bug-/Feature-Tab, Titel + Beschreibung + optionalem Screenshot (PNG/JPG/WebP, max 5 MB)
- Automatischer Kontext: URL, Locale, Viewport, UA, Timestamp, letzte 50 Console-Logs
- Submit legt Issue in `RSM-Digital-Solutions/RSM-Solution-Nexus` mit Labels `user-feedback` + `bug|feature-request`
- Screenshot wird in `.feedback-attachments/YYYY-MM/<uuid>.ext` committet
- Env-Override: `FEEDBACK_GITHUB_REPO`

## Test plan
- [ ] Bug-Flow inkl. Screenshot erzeugt Issue mit korrekten Labels
- [ ] Feature-Flow ohne Screenshot erzeugt Issue ohne Bild-Sektion
- [ ] Validation (Titel/Desc/Dateigröße/-typ) greift
- [ ] i18n DE + EN
- [ ] Error-State mit Retry
- [ ] `npm run build` grün

Spec: `docs/superpowers/specs/2026-04-21-feedback-widget-design.md`
Plan: `docs/superpowers/plans/2026-04-21-feedback-widget.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: PR-Link zurückmelden**

---

## Spec-Coverage-Check (Self-Review)

| Spec-Abschnitt | Task |
|---|---|
| Footer + Link auf eingeloggten Seiten | Task 8 (Server, session-gated), Task 10 (Mount) |
| Tabs Bug / Feature | Task 6 |
| Bug: 2 Felder, Feature: 1 Feld | Task 6 (`TabsContent`) |
| Screenshot upload, PNG/JPG/WebP, 5 MB | Task 5 + Task 1 (Konstanten) + Task 4 (Server-Defensive) |
| Console-Buffer 50 Einträge | Task 2 |
| Context-Collector | Task 3 |
| API: Multipart, Auth, Labels, Markdown-Body, Screenshot-Commit | Task 4 |
| Env `FEEDBACK_GITHUB_REPO` | Task 4 |
| Success-State mit Issue-Link | Task 6 |
| Error-State mit Retry | Task 6 |
| Client-Validation (Titel/Desc-Länge, File-Size/-Type) | Task 5 + Task 6 |
| Server-Validation defensiv | Task 4 |
| i18n DE + EN | Task 9 |
| Keine DB-Migration, keine neue Infra | alle — bestätigt |
| Manuelle Test-Checkliste | Task 11 |

Kein Gap.
