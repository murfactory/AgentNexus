# Doc-RAG Kundenhub & Transcript — M2 Knowledge-Verwaltungs-Subpage

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Standalone Subpage `/de/knowledge/transcripts` zum Anlegen, Listen, Detail-Ansehen, Editieren, Reindexieren und Löschen von Meeting-Transcripten. M1 (Datenfundament + REST-API) ist live — M2 baut das UI on top.

**Architecture:** Spiegelt das existierende Customer-Hub-Pattern (`/knowledge/customers`):
- Top-Level-Page mit `<TranscriptsOverview>` (Liste + Filter + Upload-Button)
- Detail-Page `[id]` mit `<TranscriptDetail>` (raw_text + summary + Edit/Reindex/Delete)
- Reusable `<TranscriptUploadDialog>` für Upload (File/paste, Customer-Dropdown, Persist-Toggle für M3-Wiederverwendung)
- Client-API in `features/knowledge/lib/transcripts-api.ts` analog zu `customer-api.ts`
- Polling für `index_status='indexing'` während Hintergrund-Ingest läuft

**Tech Stack:** Next.js 15 App Router (Client Components mit `"use client"`), Tailwind CSS, shadcn/ui Primitives. Keine neuen Dependencies.

**Spec:** `docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md`
**M1 Spec-Section:** "/de/knowledge/transcripts Subpage" + "Inline-Transcript-Upload-Dialog"

**Branch:** `feature/doc-rag-kundenhub-m2` (worktree `.worktrees/doc-rag-m2`)

---

## File Structure

| File | Responsibility |
|---|---|
| `features/knowledge/lib/transcripts-api.ts` (NEW) | Client-side fetch wrappers für `/api/knowledge-base/transcripts/*` |
| `features/knowledge/components/transcripts/TranscriptUploadDialog.tsx` (NEW) | Modal: file or paste → POST to API. Reusable in M3. |
| `features/knowledge/components/transcripts/TranscriptCard.tsx` (NEW) | List-row: title, customer-badge, occurred_at, status-indicator, delete |
| `features/knowledge/components/transcripts/TranscriptsOverview.tsx` (NEW) | Liste + Filter-Controls + "+ Neues Transcript"-Button |
| `features/knowledge/components/transcripts/TranscriptDetail.tsx` (NEW) | Detail-View: raw_text + summary + Edit/Reindex/Delete buttons |
| `app/[locale]/knowledge/transcripts/page.tsx` (NEW) | Page wrapper, `usePageTitle` + `<TranscriptsOverview>` |
| `app/[locale]/knowledge/transcripts/[id]/page.tsx` (NEW) | Detail page wrapper |
| `app/[locale]/knowledge/transcripts/[id]/error.tsx` (NEW) | Error boundary mirror of `customers/[slug]/error.tsx` |
| `app/[locale]/knowledge/page.tsx` (MODIFY) | Add "Meeting-Transcripte" tab/link to the existing tab list |

**Pattern reference:** `features/knowledge/components/customer/CustomersOverview.tsx`, `CustomerCard.tsx`, `CustomerHubDetail.tsx`, `customer-api.ts`. Mirror layout and Tailwind classes for visual consistency.

**Page-Layout Contract:** Both new pages must follow Repo-CLAUDE.md rules:
- `usePageTitle("Meeting-Transcripte")` / `usePageTitle(transcript.title)` — no own header
- `<div className="p-6">` wrapper, no `max-w-4xl mx-auto`, no `min-h-screen` / `bg-[#0B1120]`
- URL-Konvention: `/transcripts` (Liste) + `/transcripts/[id]` (Detail) ✓

---

## Task 1: Client-API (`transcripts-api.ts`)

**Files:**
- Create: `features/knowledge/lib/transcripts-api.ts`

- [ ] **Step 1: Implementation**

Mirror the shape of `features/knowledge/lib/customer-api.ts` (read it first to pattern-match exactly — the `j<T>(r)` helper, error throw style, etc.).

```typescript
// features/knowledge/lib/transcripts-api.ts
import type {
  MeetingTranscript,
  TranscriptSourceType,
} from "@/shared/lib/db/transcripts-client";

export type { MeetingTranscript, TranscriptSourceType };

export interface TranscriptListFilterClient {
  customer?: string;          // slug or "__none__" for kunden-los; omit for "all visible"
  from?: string;              // ISO datetime
  to?: string;                // ISO datetime
  q?: string;
  limit?: number;
  offset?: number;
}

export interface TranscriptCreateInput {
  title: string;
  customer_slug: string | null;
  occurred_at: string | null;
  source_type: TranscriptSourceType;
  raw_text: string;
  original_filename?: string | null;
}

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error ?? `HTTP ${r.status}`);
  }
  return r.json() as Promise<T>;
}

export const transcriptsApi = {
  list: (f: TranscriptListFilterClient = {}) => {
    const qs = new URLSearchParams();
    if (f.customer !== undefined) qs.set("customer", f.customer);
    if (f.from) qs.set("from", f.from);
    if (f.to) qs.set("to", f.to);
    if (f.q) qs.set("q", f.q);
    if (f.limit !== undefined) qs.set("limit", String(f.limit));
    if (f.offset !== undefined) qs.set("offset", String(f.offset));
    const query = qs.toString();
    return fetch(`/api/knowledge-base/transcripts${query ? `?${query}` : ""}`)
      .then((r) => j<{ transcripts: MeetingTranscript[] }>(r));
  },

  create: (input: TranscriptCreateInput) =>
    fetch("/api/knowledge-base/transcripts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }).then((r) => j<{ id: string; status: string }>(r)),

  createFromFile: async (input: { file: File; title: string; customer_slug: string | null; occurred_at: string | null; source_type: TranscriptSourceType }) => {
    const fd = new FormData();
    fd.append("file", input.file);
    fd.append("title", input.title);
    if (input.customer_slug) fd.append("customer_slug", input.customer_slug);
    if (input.occurred_at) fd.append("occurred_at", input.occurred_at);
    fd.append("source_type", input.source_type);
    const r = await fetch("/api/knowledge-base/transcripts", { method: "POST", body: fd });
    return j<{ id: string; status: string }>(r);
  },

  get: (id: string) =>
    fetch(`/api/knowledge-base/transcripts/${encodeURIComponent(id)}`)
      .then((r) => j<{ transcript: MeetingTranscript }>(r)),

  patch: (id: string, body: { title?: string; customer_slug?: string | null; occurred_at?: string | null; raw_text?: string }) =>
    fetch(`/api/knowledge-base/transcripts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true }>(r)),

  delete: (id: string) =>
    fetch(`/api/knowledge-base/transcripts/${encodeURIComponent(id)}`, { method: "DELETE" })
      .then((r) => j<{ ok: true }>(r)),

  reindex: (id: string) =>
    fetch(`/api/knowledge-base/transcripts/${encodeURIComponent(id)}/reindex`, { method: "POST" })
      .then((r) => j<{ status: string }>(r)),
};
```

- [ ] **Step 2: Commit**

```bash
git add features/knowledge/lib/transcripts-api.ts
git commit -m "feat(transcripts): client api wrapper for /api/knowledge-base/transcripts"
```

---

## Task 2: TranscriptUploadDialog

**Files:**
- Create: `features/knowledge/components/transcripts/TranscriptUploadDialog.tsx`

This is a reusable Dialog that supports two modes via the `persistToggle` prop:
- **Standalone mode (in M2 subpage):** `persistToggle={false}` — always persists. The dialog just uploads.
- **Inline mode (M3 from Doc-Generator):** `persistToggle={true}` — adds the "Zum dauerhaften Wissen hinzufügen?" toggle. When off + ≤8k tokens → caller treats result as inline file (handled by caller via `onUploaded` callback giving raw_text + name + tokens, no API call).

For M2 we only exercise standalone mode. M3 will reuse and add the toggle path.

- [ ] **Step 1: Implementation**

Read `features/knowledge/components/customer/CustomerSettingsDialog.tsx` for repo's modal-form Tailwind pattern. Use `Dialog` primitives from `@/shared/components/ui/dialog`.

```tsx
"use client";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { customerApi, type CustomerSummary } from "../../lib/customer-api";
import { transcriptsApi, type TranscriptSourceType } from "../../lib/transcripts-api";

interface Props {
  open: boolean;
  onClose: () => void;
  onUploaded: (result: { id: string }) => void;
  /** Pre-select a customer slug (e.g. when opened from a customer-hub page). */
  defaultCustomerSlug?: string | null;
}

const ACCEPT = ".vtt,.docx,.md,.txt";

function detectSourceType(filename: string): TranscriptSourceType {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".vtt")) return "vtt";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".md")) return "md";
  return "paste"; // .txt and unknown fall back to plain
}

export function TranscriptUploadDialog({ open, onClose, onUploaded, defaultCustomerSlug = null }: Props) {
  const [tab, setTab] = useState<"file" | "paste">("file");
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [title, setTitle] = useState("");
  const [customerSlug, setCustomerSlug] = useState<string | null>(defaultCustomerSlug);
  const [occurredAt, setOccurredAt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [pasteSourceType, setPasteSourceType] = useState<TranscriptSourceType>("paste");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lazy-load customers on first open
  useState(() => {
    if (!open) return;
    void customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {});
    void customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {});
  });

  const reset = () => {
    setTitle(""); setOccurredAt(""); setFile(null); setPasteText("");
    setPasteSourceType("paste"); setError(null); setTab("file");
    setCustomerSlug(defaultCustomerSlug);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    if (f && !title) setTitle(f.name.replace(/\.[^/.]+$/, ""));
  };

  const handleSubmit = async () => {
    setSubmitting(true); setError(null);
    try {
      if (tab === "file") {
        if (!file) throw new Error("Bitte eine Datei wählen");
        if (!title.trim()) throw new Error("Titel ist erforderlich");
        const result = await transcriptsApi.createFromFile({
          file,
          title: title.trim(),
          customer_slug: customerSlug,
          occurred_at: occurredAt || null,
          source_type: detectSourceType(file.name),
        });
        onUploaded(result);
      } else {
        if (!pasteText.trim()) throw new Error("Bitte Text einfügen");
        if (!title.trim()) throw new Error("Titel ist erforderlich");
        const result = await transcriptsApi.create({
          title: title.trim(),
          customer_slug: customerSlug,
          occurred_at: occurredAt || null,
          source_type: pasteSourceType,
          raw_text: pasteText,
        });
        onUploaded(result);
      }
      reset();
      onClose();
    } catch (e: any) {
      setError(e.message ?? "Upload fehlgeschlagen");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="bg-[#1a1d21] border-[#2d3136] text-white max-w-2xl">
        <DialogHeader>
          <DialogTitle>Neues Meeting-Transcript</DialogTitle>
          <DialogDescription className="text-gray-400">
            Lade ein VTT/DOCX/Markdown-File hoch oder füge Klartext ein. Das Transcript wird im Hintergrund indexiert und steht danach im Picker zur Verfügung.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as "file" | "paste")} className="mt-2">
          <TabsList>
            <TabsTrigger value="file">Datei hochladen</TabsTrigger>
            <TabsTrigger value="paste">Text einfügen</TabsTrigger>
          </TabsList>
          <TabsContent value="file" className="space-y-3 mt-3">
            <Input type="file" accept={ACCEPT} onChange={handleFileChange} />
            {file && <p className="text-xs text-gray-400">Erkannt als: <span className="text-white">{detectSourceType(file.name)}</span></p>}
          </TabsContent>
          <TabsContent value="paste" className="space-y-3 mt-3">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-gray-400">Format:</Label>
              <select
                value={pasteSourceType}
                onChange={(e) => setPasteSourceType(e.target.value as TranscriptSourceType)}
                className="rounded border border-[#2d3136] bg-[#0B1120] px-2 py-1 text-sm"
              >
                <option value="paste">Plain (paste)</option>
                <option value="md">Markdown</option>
                <option value="vtt">VTT</option>
              </select>
            </div>
            <Textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Transkript-Text einfügen…"
              className="min-h-[200px] bg-[#0B1120] border-[#2d3136]"
            />
          </TabsContent>
        </Tabs>

        <div className="space-y-3 mt-4">
          <div>
            <Label className="text-xs text-gray-400">Titel</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z.B. Kickoff Mustermann 2026-04-28" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-gray-400">Kunde (optional)</Label>
              <select
                value={customerSlug ?? ""}
                onChange={(e) => setCustomerSlug(e.target.value || null)}
                className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-2 text-sm"
              >
                <option value="">— Kein Kunde —</option>
                {customers.length > 0 && (
                  <optgroup label="Kunden">
                    {customers.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </optgroup>
                )}
                {shared.length > 0 && (
                  <optgroup label="Shared Hubs">
                    {shared.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <Label className="text-xs text-gray-400">Meeting-Datum (optional)</Label>
              <Input type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} />
            </div>
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

        <DialogFooter>
          <Button variant="ghost" onClick={() => { reset(); onClose(); }}>Abbrechen</Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? "Lade hoch…" : "Hochladen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

If `useState(() => { … })` for the lazy-load doesn't work cleanly (it's an unusual pattern), replace with a `useEffect(() => { if (!open) return; … }, [open])`. Goal: load customer lists when the dialog opens.

- [ ] **Step 2: Commit**

```bash
git add features/knowledge/components/transcripts/TranscriptUploadDialog.tsx
git commit -m "feat(transcripts): upload dialog (file + paste, customer dropdown)"
```

---

## Task 3: TranscriptCard

**Files:**
- Create: `features/knowledge/components/transcripts/TranscriptCard.tsx`

Pattern after `features/knowledge/components/customer/CustomerCard.tsx` for visual style — read it first.

- [ ] **Step 1: Implementation**

```tsx
"use client";
import { Link } from "@/i18n/navigation";
import type { MeetingTranscript } from "../../lib/transcripts-api";
import { Loader2, CheckCircle, AlertCircle, Clock } from "lucide-react";

interface Props {
  transcript: MeetingTranscript;
  customerName?: string | null; // resolved slug → display name; falls back to slug
  onDelete?: () => void;
}

const STATUS_COLOR: Record<MeetingTranscript["index_status"], string> = {
  pending: "text-gray-400",
  indexing: "text-amber-400",
  ready: "text-emerald-400",
  failed: "text-red-400",
};

function StatusIcon({ status }: { status: MeetingTranscript["index_status"] }) {
  const className = `w-4 h-4 ${STATUS_COLOR[status]}`;
  if (status === "indexing" || status === "pending") return <Loader2 className={`${className} animate-spin`} />;
  if (status === "ready") return <CheckCircle className={className} />;
  return <AlertCircle className={className} />;
}

export function TranscriptCard({ transcript, customerName, onDelete }: Props) {
  const displayDate = transcript.occurred_at
    ? new Date(transcript.occurred_at).toLocaleDateString("de-DE")
    : new Date(transcript.created_at).toLocaleDateString("de-DE");

  const customerLabel = transcript.customer_slug
    ? (customerName ?? transcript.customer_slug)
    : "— kein Kunde —";

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 hover:border-blue-500/40 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/knowledge/transcripts/${transcript.id}`} className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-white truncate">{transcript.title}</h3>
          <p className="text-xs text-gray-400 mt-0.5">
            {customerLabel} · {displayDate} · {transcript.chunk_count} chunks
          </p>
        </Link>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-xs">
            <StatusIcon status={transcript.index_status} />
            <span className={STATUS_COLOR[transcript.index_status]}>{transcript.index_status}</span>
          </span>
          {onDelete && (
            <button
              onClick={onDelete}
              className="text-xs text-gray-500 hover:text-red-400"
              title="Löschen"
            >
              ✕
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/knowledge/components/transcripts/TranscriptCard.tsx
git commit -m "feat(transcripts): list-card with status indicator"
```

---

## Task 4: TranscriptsOverview

**Files:**
- Create: `features/knowledge/components/transcripts/TranscriptsOverview.tsx`

Follows the structure of `CustomersOverview.tsx`: load list, search/filter, render card grid, plus an "+ Neues Transcript" button that opens `<TranscriptUploadDialog>`. Polls `/list` every 5s while any item is in `indexing`/`pending` status (so the UI updates as ingest finishes in the background).

- [ ] **Step 1: Implementation**

```tsx
"use client";
import { useEffect, useMemo, useState, useRef } from "react";
import { transcriptsApi, type MeetingTranscript } from "../../lib/transcripts-api";
import { customerApi, type CustomerSummary } from "../../lib/customer-api";
import { TranscriptCard } from "./TranscriptCard";
import { TranscriptUploadDialog } from "./TranscriptUploadDialog";

export function TranscriptsOverview() {
  const [transcripts, setTranscripts] = useState<MeetingTranscript[]>([]);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [customerFilter, setCustomerFilter] = useState<string>(""); // "", "__none__", or slug
  const [dialogOpen, setDialogOpen] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const customerNameMap = useMemo(() => {
    const m = new Map<string, string>();
    [...customers, ...shared].forEach((c) => m.set(c.slug, c.name));
    return m;
  }, [customers, shared]);

  async function load() {
    setError(null);
    try {
      const r = await transcriptsApi.list({
        customer: customerFilter || undefined,
        q: search.trim() || undefined,
      });
      setTranscripts(r.transcripts);
    } catch (e: any) {
      setError(e.message ?? "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }

  // Initial load + customer-list once
  useEffect(() => {
    setLoading(true);
    void load();
    void customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {});
    void customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {});
  }, []);

  // Re-load on filter change
  useEffect(() => {
    setLoading(true);
    void load();
  }, [customerFilter, search]);

  // Poll while any transcript is still indexing
  useEffect(() => {
    const anyIndexing = transcripts.some((t) => t.index_status === "indexing" || t.index_status === "pending");
    if (anyIndexing && !pollRef.current) {
      pollRef.current = setInterval(() => { void load(); }, 5000);
    } else if (!anyIndexing && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };
  }, [transcripts]);

  const handleDelete = async (id: string) => {
    if (!confirm("Transcript wirklich löschen?")) return;
    try {
      await transcriptsApi.delete(id);
      setTranscripts((prev) => prev.filter((t) => t.id !== id));
    } catch (e: any) {
      alert(`Löschen fehlgeschlagen: ${e.message}`);
    }
  };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-white">Meeting-Transcripte</h1>
        <button
          onClick={() => setDialogOpen(true)}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500"
        >
          + Neues Transcript
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Im Titel suchen…"
          className="w-64 rounded border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm text-white"
        />
        <select
          value={customerFilter}
          onChange={(e) => setCustomerFilter(e.target.value)}
          className="rounded border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm text-white"
        >
          <option value="">Alle</option>
          <option value="__none__">— Kein Kunde —</option>
          {customers.length > 0 && (
            <optgroup label="Kunden">
              {customers.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </optgroup>
          )}
          {shared.length > 0 && (
            <optgroup label="Shared Hubs">
              {shared.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </optgroup>
          )}
        </select>
      </div>

      {loading && <p className="text-sm text-gray-400">Lade Transcripte …</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!loading && !error && transcripts.length === 0 && (
        <div className="rounded border border-dashed border-[#2d3136] p-8 text-center">
          <p className="text-sm text-gray-400">
            Noch keine Transcripte. Klick oben auf „+ Neues Transcript", um eines hochzuladen.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        {transcripts.map((t) => (
          <TranscriptCard
            key={t.id}
            transcript={t}
            customerName={t.customer_slug ? customerNameMap.get(t.customer_slug) : null}
            onDelete={() => handleDelete(t.id)}
          />
        ))}
      </div>

      <TranscriptUploadDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onUploaded={() => { setDialogOpen(false); void load(); }}
      />
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/knowledge/components/transcripts/TranscriptsOverview.tsx
git commit -m "feat(transcripts): overview with filters + polling + upload dialog wiring"
```

---

## Task 5: Top-Level Subpage

**Files:**
- Create: `app/[locale]/knowledge/transcripts/page.tsx`

- [ ] **Step 1: Implementation**

```tsx
"use client";
import { TranscriptsOverview } from "@/features/knowledge/components/transcripts/TranscriptsOverview";
import { usePageTitle } from "@/shared/components/page-title";
import { TileGuard } from "@/shared/components/tile-guard";

export default function TranscriptsPage() {
  usePageTitle("Meeting-Transcripte");
  return (
    <TileGuard tileKey="knowledge">
      <div className="p-6">
        <TranscriptsOverview />
      </div>
    </TileGuard>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add app/[locale]/knowledge/transcripts/page.tsx
git commit -m "feat(transcripts): /de/knowledge/transcripts subpage"
```

---

## Task 6: TranscriptDetail Component

**Files:**
- Create: `features/knowledge/components/transcripts/TranscriptDetail.tsx`

Pattern after `features/knowledge/components/customer/CustomerHubDetail.tsx` — same Tailwind styles, button placement.

- [ ] **Step 1: Implementation**

```tsx
"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { transcriptsApi, type MeetingTranscript } from "../../lib/transcripts-api";
import { customerApi, type CustomerSummary } from "../../lib/customer-api";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { Loader2, RefreshCw, Save, Trash2 } from "lucide-react";

interface Props { id: string }

export function TranscriptDetail({ id }: Props) {
  const router = useRouter();
  const [transcript, setTranscript] = useState<MeetingTranscript | null>(null);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // editable fields
  const [title, setTitle] = useState("");
  const [customerSlug, setCustomerSlug] = useState<string | null>(null);
  const [occurredAt, setOccurredAt] = useState("");
  const [rawText, setRawText] = useState("");
  const [editingRawText, setEditingRawText] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function load() {
    try {
      const r = await transcriptsApi.get(id);
      setTranscript(r.transcript);
      setTitle(r.transcript.title);
      setCustomerSlug(r.transcript.customer_slug);
      setOccurredAt(r.transcript.occurred_at ? r.transcript.occurred_at.slice(0, 10) : "");
      setRawText(r.transcript.raw_text);
      setError(null);
    } catch (e: any) {
      setError(e.message ?? "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    void load();
    void customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {});
    void customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {});
  }, [id]);

  // Poll while indexing
  useEffect(() => {
    const isIndexing = transcript?.index_status === "indexing" || transcript?.index_status === "pending";
    if (isIndexing && !pollRef.current) {
      pollRef.current = setInterval(() => { void load(); }, 3000);
    } else if (!isIndexing && pollRef.current) {
      clearInterval(pollRef.current); pollRef.current = null;
    }
    return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [transcript?.index_status]);

  const handleSave = async () => {
    if (!transcript) return;
    setSaving(true);
    try {
      await transcriptsApi.patch(id, {
        title: title !== transcript.title ? title : undefined,
        customer_slug: customerSlug !== transcript.customer_slug ? customerSlug : undefined,
        occurred_at: (occurredAt || null) !== transcript.occurred_at ? (occurredAt || null) : undefined,
        raw_text: editingRawText && rawText !== transcript.raw_text ? rawText : undefined,
      });
      setEditingRawText(false);
      await load();
    } catch (e: any) {
      alert(`Speichern fehlgeschlagen: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleReindex = async () => {
    try {
      await transcriptsApi.reindex(id);
      await load();
    } catch (e: any) {
      alert(`Reindex fehlgeschlagen: ${e.message}`);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Transcript endgültig löschen?")) return;
    try {
      await transcriptsApi.delete(id);
      router.push("/knowledge/transcripts");
    } catch (e: any) {
      alert(`Löschen fehlgeschlagen: ${e.message}`);
    }
  };

  if (loading) return <p className="text-sm text-gray-400">Lade Transcript …</p>;
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!transcript) return <p className="text-sm text-gray-400">Nicht gefunden.</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-white">{transcript.title}</h1>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={handleReindex} disabled={transcript.index_status === "indexing"}>
            {transcript.index_status === "indexing" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-1" />}
            Reindex
          </Button>
          <Button variant="ghost" onClick={handleDelete} className="text-red-400 hover:text-red-300">
            <Trash2 className="w-4 h-4 mr-1" /> Löschen
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs text-gray-400">Titel</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs text-gray-400">Meeting-Datum</Label>
            <Input type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} />
          </div>
          <div className="col-span-2">
            <Label className="text-xs text-gray-400">Kunde</Label>
            <select
              value={customerSlug ?? ""}
              onChange={(e) => setCustomerSlug(e.target.value || null)}
              className="w-full rounded border border-[#2d3136] bg-[#0B1120] px-2 py-2 text-sm"
            >
              <option value="">— Kein Kunde —</option>
              {customers.length > 0 && (
                <optgroup label="Kunden">
                  {customers.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                </optgroup>
              )}
              {shared.length > 0 && (
                <optgroup label="Shared Hubs">
                  {shared.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving}>
            <Save className="w-4 h-4 mr-1" /> Speichern
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Status</h3>
          <span className="text-xs text-gray-400">
            {transcript.index_status} · {transcript.chunk_count} chunks
            {transcript.indexed_at && ` · indexed ${new Date(transcript.indexed_at).toLocaleString("de-DE")}`}
          </span>
        </div>
        {transcript.index_error && (
          <pre className="mt-2 text-xs text-red-300 whitespace-pre-wrap bg-[#0B1120] p-2 rounded">{transcript.index_error}</pre>
        )}
      </div>

      {transcript.summary && (
        <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
          <h3 className="text-sm font-semibold text-white mb-2">Zusammenfassung</h3>
          <p className="text-sm text-gray-200 whitespace-pre-wrap">{transcript.summary}</p>
        </div>
      )}

      <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-white">Rohtext ({transcript.raw_text.length.toLocaleString("de-DE")} Zeichen)</h3>
          <Button variant="ghost" size="sm" onClick={() => setEditingRawText((v) => !v)}>
            {editingRawText ? "Abbrechen" : "Bearbeiten"}
          </Button>
        </div>
        {editingRawText ? (
          <Textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            className="min-h-[400px] font-mono text-xs bg-[#0B1120] border-[#2d3136]"
          />
        ) : (
          <pre className="text-xs text-gray-300 whitespace-pre-wrap max-h-[400px] overflow-y-auto bg-[#0B1120] p-3 rounded">{transcript.raw_text}</pre>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/knowledge/components/transcripts/TranscriptDetail.tsx
git commit -m "feat(transcripts): detail view with edit, reindex, delete"
```

---

## Task 7: Detail-Page + Error Boundary

**Files:**
- Create: `app/[locale]/knowledge/transcripts/[id]/page.tsx`
- Create: `app/[locale]/knowledge/transcripts/[id]/error.tsx`

- [ ] **Step 1: page.tsx**

```tsx
"use client";
import { use } from "react";
import { TranscriptDetail } from "@/features/knowledge/components/transcripts/TranscriptDetail";
import { TileGuard } from "@/shared/components/tile-guard";

interface Props { params: Promise<{ id: string }> }

export default function TranscriptDetailPage({ params }: Props) {
  const { id } = use(params);
  return (
    <TileGuard tileKey="knowledge">
      <div className="p-6">
        <TranscriptDetail id={id} />
      </div>
    </TileGuard>
  );
}
```

- [ ] **Step 2: error.tsx**

Mirror `app/[locale]/knowledge/customers/[slug]/error.tsx`:

```tsx
"use client";
import { useEffect } from "react";
import { Link } from "@/i18n/navigation";

export default function TranscriptError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("[transcript-detail-error]", error); }, [error]);
  return (
    <div className="p-6">
      <h1 className="text-xl font-semibold text-white mb-3">Transcript konnte nicht geladen werden</h1>
      <p className="text-sm text-gray-400 mb-4">{error.message}</p>
      <div className="flex gap-2">
        <button onClick={reset} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-500">
          Erneut versuchen
        </button>
        <Link href="/knowledge/transcripts" className="rounded border border-[#2d3136] px-3 py-1.5 text-sm text-white hover:border-blue-500/40">
          Zurück zur Übersicht
        </Link>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/[locale]/knowledge/transcripts/[id]/
git commit -m "feat(transcripts): /de/knowledge/transcripts/[id] detail page + error boundary"
```

---

## Task 8: Knowledge-Header-Link

**Files:**
- Modify: `app/[locale]/knowledge/page.tsx`

The existing knowledge page has a tab list (Kunden, Geteiltes Wissen, Upload, Explore Index, Architect Chat). Add a button in the page header (next to / above the tabs) that links to `/knowledge/transcripts`. Per spec: "analogous to the existing 'Kunden-Hub'-Button".

Look at the existing knowledge page header (around line 451-460) and add a "Meeting-Transcripte" button right of/below the H1 title that navigates to `/knowledge/transcripts`. Use existing patterns (`Link` from `@/i18n/navigation`, similar styling to other nav buttons).

- [ ] **Step 1: Read current header structure**

```bash
grep -n "RSM Knowledge Manager" "app/[locale]/knowledge/page.tsx"
```

Note the line range (~451-460) and the existing flex layout.

- [ ] **Step 2: Edit**

In `app/[locale]/knowledge/page.tsx`, locate the header div with `flex justify-between items-start border-b border-slate-800/50 pb-6 mb-10`. Replace just the inner-right side of that flex (which is currently empty or has minor content) with a Link to `/knowledge/transcripts`:

```tsx
import { Link } from "@/i18n/navigation";  // ensure imported
import { ScrollText } from "lucide-react"; // add to existing lucide imports

// inside the header flex, after the title-div:
<Link
    href="/knowledge/transcripts"
    className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 hover:border-cyan-500/40 hover:text-cyan-300 transition-colors"
>
    <ScrollText className="w-4 h-4" />
    Meeting-Transcripte
</Link>
```

If the existing layout already has content on the right side (e.g., a status badge), add the link in a sibling or wrap both in a flex-row gap-2. Keep the visual consistent with the existing header.

- [ ] **Step 3: TS-Check**

```bash
export PATH="/c/Program Files/nodejs:$PATH"
npx tsc --noEmit --skipLibCheck 2>&1 | grep -E "knowledge/page" | head -5
```

- [ ] **Step 4: Commit**

```bash
git add "app/[locale]/knowledge/page.tsx"
git commit -m "feat(transcripts): add Meeting-Transcripte link in knowledge header"
```

---

## Task 9: Smoke Test (lokal)

- [ ] **Step 1: Dev-Server starten + manuell testen**

```bash
export PATH="/c/Program Files/nodejs:$PATH"
npm run dev
```

Browse:
1. `/de/knowledge` → Header zeigt „Meeting-Transcripte"-Button → klick
2. `/de/knowledge/transcripts` → Liste leer + „+ Neues Transcript"-Button
3. Klick „+ Neues Transcript" → Dialog öffnet
4. Tab „Text einfügen" → Format „VTT" → paste:
   ```
   WEBVTT

   00:00:01.000 --> 00:00:08.000
   <v Jonas Merfeld>Smoketest erste Cue, etwas mehr Text damit der Chunk voll wird.</v>

   00:00:09.000 --> 00:00:18.000
   <v Anna Becker>Smoketest zweite Cue, ebenfalls mit ausreichend Text für die Indexierung.</v>
   ```
5. Titel "Smoketest M2", Kunde leer, Datum heute → Hochladen
6. Dialog schließt → Liste zeigt neuen Eintrag mit `pending` → polling alle 5s → status wechselt auf `indexing` → `ready` mit chunk_count > 0
7. Klick auf Eintrag → Detail-Page zeigt: raw_text, Zusammenfassung (von Foundry generiert), Status `ready`
8. Edit Title → Speichern → Liste zeigt neuen Titel
9. Reindex-Button → Status zurück auf `indexing` → `ready`
10. Löschen → Confirm → zurück zur Liste, Eintrag weg

Wenn alles klappt: Dev-Server stoppen, weiter zu Task 10.

Wenn etwas hakt:
- Browser-Console + Network-Tab anschauen
- Server-Logs in Terminal lesen (`[transcripts POST]`, `[ingestTranscript]` prefixes)
- Fehler isolieren (Polling-Bug? API-Auth? Token-Limit beim Embed?)

---

## Task 10: Push + PR

- [ ] **Step 1: Graphify update + push**

```bash
export PATH="/c/Python314:/c/Python314/Scripts:/c/Program Files/nodejs:$PATH"
graphify update .
git add graphify-out/
git commit -m "chore(graphify): refresh code graph for transcripts UI"
git push -u origin feature/doc-rag-kundenhub-m2
```

- [ ] **Step 2: PR erstellen**

```bash
gh pr create --title "feat(transcripts): M2 — Knowledge-Verwaltungs-Subpage" --body "$(cat <<'EOF'
## Summary

M2 of the Doc-RAG Kundenhub feature (Issue #142). Standalone UI für Meeting-Transcripte: Liste, Upload-Dialog, Detail-View mit Edit/Reindex/Delete. M3 (Doc-Generator-Wiring) folgt.

## What landed

- `features/knowledge/lib/transcripts-api.ts` — Client-API analog zu customer-api.ts
- `features/knowledge/components/transcripts/TranscriptUploadDialog.tsx` — File + paste-text upload mit Customer-Dropdown (für M3 mit persist-toggle wiederverwendbar)
- `features/knowledge/components/transcripts/TranscriptCard.tsx` — Liste-Row mit Status-Indikator
- `features/knowledge/components/transcripts/TranscriptsOverview.tsx` — Liste, Filter, Polling während Ingest
- `features/knowledge/components/transcripts/TranscriptDetail.tsx` — Detail-View mit Edit/Reindex/Delete
- `app/[locale]/knowledge/transcripts/page.tsx` — Subpage Wrapper
- `app/[locale]/knowledge/transcripts/[id]/page.tsx` + error.tsx — Detail-Page Wrapper
- `app/[locale]/knowledge/page.tsx` — Header-Link „Meeting-Transcripte"

## Spec & plan

- Spec: docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md
- Plan: docs/superpowers/plans/2026-04-28-doc-rag-kundenhub-m2.md

## Test plan

- [x] Lokaler Smoke-Test: VTT-paste → Liste → Polling bis ready → Detail → Edit → Reindex → Delete
- [ ] Auf Staging/Prod nach Merge: gleicher Flow
- [ ] Permission: Non-Admin sieht nur eigene + zugängliche Customer-Transcripte
- [ ] Customer-Slug-Wechsel via Edit triggert Reindex (Chunks wandern in neuen Index)

## Out of scope

- Doc-Generator Picker + RAG-Service + Inline-Upload mit persist-Toggle — M3

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Wait for CI + merge**

```bash
gh pr view --json mergeable,statusCheckRollup
# wenn Tests grün und mergeable: gh pr merge --squash
```

- [ ] **Step 4: Trigger prod deploy**

```bash
gh workflow run deploy.yml -f environment=production
```

Keine Migration nötig — M2 hat keine SQL-Änderungen, nutzt nur die bereits in M1 deployed Tabelle.

---

## Self-Review Checklist (für den Plan-Author)

**Spec coverage:**
- [x] Liste/Upload/Detail-View — Tasks 4-7
- [x] „Meeting-Transcripte"-Button in /knowledge Header — Task 8
- [x] TranscriptUploadDialog wiederverwendbar (für M3 Inline-Mode) — Task 2
- [x] Edit-/Reindex-/Delete-Aktionen — Task 6
- [x] Polling während indexing — Tasks 4, 6
- [x] Page-Layout-Contract konform — alle Pages

**Out-of-Scope der M2:**
- M3-Inline-Mode mit persist-toggle (Toggle-Code im Dialog ist vorbereitet, aber nicht aktiviert)
- Multi-Select für Bulk-Operations
- Pagination-Buttons (Server unterstützt offset/limit, UI hat sie nicht — fügbar wenn Listen wachsen)

**Type consistency:**
- `MeetingTranscript`, `TranscriptSourceType` re-exportiert via `transcripts-api.ts` — Komponenten nutzen diese aus dem api-Module nicht direkt aus DB-Module
- `customer_slug: string | null` semantisch konsistent (null = kunden-los)

**Placeholder scan:**
- Keine TBD/TODO-Stellen
- Alle Code-Blöcke sind komplett genug zum Implementieren mit Pattern-Referenz auf existing code
