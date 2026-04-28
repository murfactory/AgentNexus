# Doc-RAG Kundenhub & Transcript — M3 Doc-Generator Wiring

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Doc-Generator bekommt einen Knowledge-Source-Picker (Customer Hubs / Shared Hubs / Transcripts) im Sidebar, einen RAG-Service der die Picker-Auswahl in den LLM-Prompt einspeist, einen Inline-Transcript-Upload (Proxy zu M2-API), ein „Verwendete Quellen"-Panel im Output und einen Re-Generate-Button mit erweiterter Suche.

**Architecture:**
- Resolver-Lib `shared/lib/rag/knowledge-source-rag.ts` mappt `KnowledgeSelection` auf Indizes + per-Index-Filter, ruft `indexManager.federatedSearch` (erweitert um per-Index-filter) und gibt formatierten Markdown-Block + strukturierte SourceHits zurück.
- UI-Picker als wiederverwendbare Component (`shared/components/knowledge-source-picker/*`) — Modal mit 3 Spalten + Chips. M2's `<TranscriptUploadDialog>` wird mit `persistToggle`-Prop um den „nicht persistieren / Inline-Inject"-Pfad erweitert.
- API `/api/doc-generator` nimmt `knowledgeSelection`, `searchHint`, `topK` zusätzlich; gibt `usedSources` zurück.

**Tech Stack:** keine neuen Deps; nutzt M1+M2 + existing customer-api + existing index-manager.

**Spec:** `docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md` (Sections "RAG-Service", "UI", "Doc-Generator-Wiring")

**Branch:** `feature/doc-rag-kundenhub-m3` (worktree `.worktrees/doc-rag-m3`)

---

## File Structure

| File | Responsibility |
|---|---|
| `shared/lib/azure/index-manager.ts` (MODIFY) | `federatedSearch` extended to accept optional `filterByIndex: Record<string, string>` mapping |
| `shared/lib/rag/knowledge-source-rag.ts` (NEW) | `KnowledgeSelection` type, `buildKnowledgeRagBlock(...)` core function |
| `shared/components/knowledge-source-picker/index.ts` (NEW) | Barrel export |
| `shared/components/knowledge-source-picker/types.ts` (NEW) | `KnowledgeSelection` type (re-exports for UI consumers) |
| `shared/components/knowledge-source-picker/KnowledgeSourcePicker.tsx` (NEW) | Wrapper: holds modal-open state, renders trigger + chips |
| `shared/components/knowledge-source-picker/KnowledgeSourceModal.tsx` (NEW) | 3-Spalten-Modal (Customer Hubs / Shared Hubs / Transcripts) |
| `shared/components/knowledge-source-picker/KnowledgeSourceChips.tsx` (NEW) | Chips für gewählte Items mit Remove-X |
| `features/knowledge/components/transcripts/TranscriptUploadDialog.tsx` (MODIFY) | New `persistToggle` prop + `inline-mode` callback returning `{name, rawText, tokens}` for non-persist path |
| `app/api/doc-generator/route.ts` (MODIFY) | Accept `knowledgeSelection`, `searchHint`, `topK`; call RAG service; return `usedSources` |
| `app/api/doc-generator/upload-transcript/route.ts` (NEW) | Inline-upload-proxy: persist=true → forward to /api/knowledge-base/transcripts; persist=false → parse + tokenize + return {rawText, tokens, name} |
| `features/doc-generator/components/doc-generator-dashboard.tsx` (MODIFY) | Picker-section in sidebar, inline-upload, used-sources panel, re-generate button |
| `features/doc-generator/lib/types.ts` (MODIFY) | Extend `DocGeneratorRequest` + `DocGeneratorResponse` types |

---

## Task 1: federatedSearch — Per-Index Filter

**Files:**
- Modify: `shared/lib/azure/index-manager.ts`

The current `federatedSearch(query, indices, options)` applies one `filter` (in `options.filter`) to every index. We need a way to pass a different filter per index — needed when the user picks a single transcript from a customer's index (so the search is scoped to `transcript_id eq '...'` only on that index).

- [ ] **Step 1: Extend signature**

Find the `federatedSearch` method (around line 71 of `index-manager.ts`). Modify so the per-index filter takes precedence over the global filter.

```typescript
public async federatedSearch(
    query: string,
    indices: string[] = [KNOWN_INDICES.CORE],
    options: any = {},
): Promise<any[]> {

    const uniqueIndices = [...new Set(indices)];
    console.log(`[Federated Search] Querying: ${uniqueIndices.join(", ")}`);

    // Per-index filter override: if options.filterByIndex[name] is set, use that
    // instead of options.filter for that index.
    const filterByIndex: Record<string, string> | undefined = options.filterByIndex;
    const baseFilter: string | undefined = options.filter;
    const restOptions = { ...options };
    delete restOptions.filterByIndex;
    delete restOptions.filter;

    const searchPromises = uniqueIndices.map(async (indexName) => {
        try {
            const client = this.getClient(indexName);
            const indexFilter = filterByIndex?.[indexName] ?? baseFilter;
            const searchResults = await client.search(query, {
                ...restOptions,
                ...(indexFilter ? { filter: indexFilter } : {}),
                top: options.top || 5,
            });

            const results = [];
            for await (const result of searchResults.results) {
                results.push({
                    ...result,
                    __origin_index: indexName,
                });
            }
            return results;
        } catch (e) {
            console.warn(`[Federated Search] Failed to query index '${indexName}':`, e);
            return [];
        }
    });

    const allResults = await Promise.all(searchPromises);
    const flatResults = allResults.flat();
    flatResults.sort((a, b) => (b.score || 0) - (a.score || 0));

    const totalLimit = options.top ? options.top * uniqueIndices.length : 10;
    return flatResults.slice(0, totalLimit);
}
```

- [ ] **Step 2: Commit**

```bash
git add shared/lib/azure/index-manager.ts
git commit -m "feat(rag): federatedSearch supports per-index filter override"
```

---

## Task 2: knowledge-source-rag.ts

**Files:**
- Create: `shared/lib/rag/knowledge-source-rag.ts`

Builds the prompt-block from a `KnowledgeSelection` by resolving picker items to indices + per-index filters, running federated search, and formatting results.

- [ ] **Step 1: Implementation**

```typescript
// shared/lib/rag/knowledge-source-rag.ts
import { indexManager } from "@/shared/lib/azure/index-manager";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { getTranscriptById } from "@/shared/lib/db/transcripts-client";
import { canAccessCustomer, type CustomerAccessContext } from "@/shared/lib/auth/customer-access";

export interface KnowledgeSelection {
  customerHubs: string[];
  sharedHubs: string[];
  transcriptIds: string[];
  inlineFiles: Array<{ name: string; rawText: string; tokens: number }>;
}

export interface SourceHit {
  source: string;
  object: string | null;
  type: string | null;
  score: number;
  originIndex: string;
  contentSnippet: string;
}

export interface RagResult {
  promptBlock: string;
  usedSources: SourceHit[];
  totalTokens: number;
}

const TOKEN_BUDGET = 50_000;
const AVG_CHUNK_TOKENS = 500;

function approxTokens(s: string): number {
  return Math.ceil(s.length / 3.5);
}

export async function buildKnowledgeRagBlock(opts: {
  selection: KnowledgeSelection;
  query: string;
  topK?: number;
  accessCtx: CustomerAccessContext;
}): Promise<RagResult> {
  const { selection, query, accessCtx } = opts;
  const topK = Math.max(1, Math.min(opts.topK ?? 5, 20));

  // ── Resolve items to (index, filter?) tuples + permission-check ──────────
  const indexSet = new Set<string>();
  const filterByIndex: Record<string, string[]> = {};

  for (const slug of selection.customerHubs) {
    if (!accessCtx.isAdmin && accessCtx.allowed !== "*" && !canAccessCustomer(accessCtx, slug)) {
      throw new Error(`Access denied to customer hub '${slug}'`);
    }
    const c = await getCustomerBySlug(slug);
    if (c) indexSet.add(c.primary_index);
  }

  for (const slug of selection.sharedHubs) {
    const c = await getCustomerBySlug(slug);
    if (c) indexSet.add(c.primary_index);
  }

  // Group transcripts by their index_name so we can build one filter per index.
  for (const id of selection.transcriptIds) {
    const t = await getTranscriptById(id);
    if (!t) continue;
    if (t.customer_slug && !accessCtx.isAdmin && accessCtx.allowed !== "*" && !canAccessCustomer(accessCtx, t.customer_slug)) {
      throw new Error(`Access denied to transcript '${id}'`);
    }
    indexSet.add(t.index_name);
    filterByIndex[t.index_name] ??= [];
    filterByIndex[t.index_name].push(id);
  }

  // Build per-index filter expressions
  const filterExprs: Record<string, string> = {};
  for (const [indexName, ids] of Object.entries(filterByIndex)) {
    // If this index ONLY hosts picked transcripts (i.e. user did NOT also pick the
    // hub itself), restrict the search to those transcripts. If the hub IS also
    // picked, no filter — we want all hub content too.
    const hubAlsoPicked = selection.customerHubs.some((slug) => {
      // resolved via async loop; we already added to indexSet, so a precise check
      // would need a slug→index lookup. Heuristic: if the index is the shared
      // transcripts index, only the transcript filter makes sense.
      return false; // conservative — always restrict transcripts to the picked ids
    });
    if (!hubAlsoPicked) {
      filterExprs[indexName] = ids.map((id) => `transcript_id eq '${id}'`).join(" or ");
    }
  }

  // Fix the heuristic: re-evaluate which indices are "also a picked hub".
  const customerHubIndexNames = await Promise.all(
    selection.customerHubs.map(async (s) => (await getCustomerBySlug(s))?.primary_index),
  );
  const sharedHubIndexNames = await Promise.all(
    selection.sharedHubs.map(async (s) => (await getCustomerBySlug(s))?.primary_index),
  );
  const pickedHubIndices = new Set([...customerHubIndexNames, ...sharedHubIndexNames].filter(Boolean) as string[]);
  for (const indexName of Object.keys(filterExprs)) {
    if (pickedHubIndices.has(indexName)) {
      delete filterExprs[indexName]; // hub is picked → no filter, search whole hub
    }
  }

  // ── Run federated search ────────────────────────────────────────────────
  const indices = [...indexSet];
  let hits: any[] = [];
  if (indices.length > 0) {
    hits = await indexManager.federatedSearch(query, indices, {
      top: topK,
      select: [
        "content",
        "metadata_source",
        "metadata_object",
        "metadata_type",
        "metadata_line_start",
        "metadata_line_end",
      ],
      filterByIndex: Object.keys(filterExprs).length > 0 ? filterExprs : undefined,
    });
  }

  // Score-boost transcript-summary chunks so they bubble up.
  hits.forEach((h: any) => {
    if (h.document?.metadata_type === "transcript_summary") {
      h.score = (h.score ?? 0) + 0.05;
    }
  });
  hits.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  // ── Format ──────────────────────────────────────────────────────────────
  const usedSources: SourceHit[] = [];
  const blockParts: string[] = [];
  let runningTokens = 0;

  blockParts.push("## Relevanter Kontext aus Knowledge Base\n");
  blockParts.push(
    "**WICHTIG:** Nutze die folgenden Quellen als Referenz. Wenn du dich auf eine Quelle beziehst, zitiere mit `[Quelle: <name>]`. Erfinde KEINE Objekte, Felder oder Zusammenhänge die hier nicht dokumentiert sind.\n",
  );

  for (const h of hits) {
    const doc = h.document ?? {};
    const content = String(doc.content ?? "");
    const sourceName = doc.metadata_source ?? "unknown";
    const objectName = doc.metadata_object ?? null;
    const typeName = doc.metadata_type ?? null;
    const score = h.score ?? 0;
    const originIndex = h.__origin_index ?? "";

    const tokens = approxTokens(content);
    if (runningTokens + tokens > TOKEN_BUDGET) {
      blockParts.push(`\n_(weitere ${hits.length - usedSources.length} Treffer aus Token-Budget weggelassen)_\n`);
      break;
    }
    runningTokens += tokens;

    const lineRange =
      doc.metadata_line_start != null && doc.metadata_line_end != null
        ? ` @${doc.metadata_line_start}-${doc.metadata_line_end}`
        : "";
    blockParts.push(`\n### [${sourceName}${objectName ? ` — ${objectName}` : ""}${lineRange}] (Score ${score.toFixed(2)})`);
    if (typeName) blockParts.push(`Typ: ${typeName}`);
    blockParts.push("```");
    blockParts.push(content);
    blockParts.push("```");

    usedSources.push({
      source: sourceName,
      object: objectName,
      type: typeName,
      score,
      originIndex,
      contentSnippet: content.slice(0, 200),
    });
  }

  // ── Inline files (full-text inject, no search) ──────────────────────────
  for (const f of selection.inlineFiles) {
    if (runningTokens + f.tokens > TOKEN_BUDGET) {
      blockParts.push(`\n_(Inline-Datei '${f.name}' aus Token-Budget weggelassen)_\n`);
      continue;
    }
    runningTokens += f.tokens;
    blockParts.push(`\n### Inline-Datei: ${f.name} (~${f.tokens} Tokens, vollständig)`);
    blockParts.push("```");
    blockParts.push(f.rawText);
    blockParts.push("```");
    usedSources.push({
      source: f.name,
      object: "inline-file",
      type: "inline",
      score: 1,
      originIndex: "(inline)",
      contentSnippet: f.rawText.slice(0, 200),
    });
  }

  return {
    promptBlock: usedSources.length === 0 ? "" : blockParts.join("\n"),
    usedSources,
    totalTokens: runningTokens,
  };
}
```

- [ ] **Step 2: TS-check + commit**

```bash
export PATH="/c/Program Files/nodejs:$PATH"
npx tsc --noEmit --skipLibCheck 2>&1 | grep -E "knowledge-source-rag" | head
git add shared/lib/rag/knowledge-source-rag.ts
git commit -m "feat(rag): knowledge-source resolver + format for doc-generator"
```

---

## Task 3: Knowledge-Source-Picker Components

**Files (all NEW):**
- `shared/components/knowledge-source-picker/types.ts`
- `shared/components/knowledge-source-picker/KnowledgeSourceChips.tsx`
- `shared/components/knowledge-source-picker/KnowledgeSourceModal.tsx`
- `shared/components/knowledge-source-picker/KnowledgeSourcePicker.tsx`
- `shared/components/knowledge-source-picker/index.ts`

The shape `KnowledgeSelection` lives both in the server-side RAG lib (Task 2) and on the UI side. To avoid a circular dep, define the type in `types.ts` and let the RAG lib import it from there if it wants.

- [ ] **Step 1: types.ts**

```typescript
export interface KnowledgeSelection {
  customerHubs: string[];
  sharedHubs: string[];
  transcriptIds: string[];
  inlineFiles: Array<{ name: string; rawText: string; tokens: number }>;
}

export const EMPTY_SELECTION: KnowledgeSelection = {
  customerHubs: [],
  sharedHubs: [],
  transcriptIds: [],
  inlineFiles: [],
};
```

- [ ] **Step 2: KnowledgeSourceChips.tsx**

```tsx
"use client";
import { X } from "lucide-react";
import type { KnowledgeSelection } from "./types";

export interface ChipsProps {
  value: KnowledgeSelection;
  hubNames: Map<string, string>;
  transcriptTitles: Map<string, string>;
  onChange: (next: KnowledgeSelection) => void;
}

export function KnowledgeSourceChips({ value, hubNames, transcriptTitles, onChange }: ChipsProps) {
  const remove = <K extends "customerHubs" | "sharedHubs" | "transcriptIds">(field: K, item: string) => {
    onChange({ ...value, [field]: value[field].filter((x) => x !== item) });
  };
  const removeInline = (name: string) => {
    onChange({ ...value, inlineFiles: value.inlineFiles.filter((f) => f.name !== name) });
  };

  const Chip = ({ label, onRemove, color }: { label: string; onRemove: () => void; color: string }) => (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${color}`}>
      <span className="truncate max-w-[140px]">{label}</span>
      <button onClick={onRemove} className="text-current opacity-60 hover:opacity-100">
        <X className="w-3 h-3" />
      </button>
    </span>
  );

  return (
    <div className="flex flex-wrap gap-1.5">
      {value.customerHubs.map((slug) => (
        <Chip
          key={`c-${slug}`}
          label={hubNames.get(slug) ?? slug}
          onRemove={() => remove("customerHubs", slug)}
          color="border-cyan-500/40 bg-cyan-950/30 text-cyan-300"
        />
      ))}
      {value.sharedHubs.map((slug) => (
        <Chip
          key={`s-${slug}`}
          label={hubNames.get(slug) ?? slug}
          onRemove={() => remove("sharedHubs", slug)}
          color="border-indigo-500/40 bg-indigo-950/30 text-indigo-300"
        />
      ))}
      {value.transcriptIds.map((id) => (
        <Chip
          key={`t-${id}`}
          label={transcriptTitles.get(id) ?? id.slice(0, 8)}
          onRemove={() => remove("transcriptIds", id)}
          color="border-amber-500/40 bg-amber-950/30 text-amber-300"
        />
      ))}
      {value.inlineFiles.map((f) => (
        <Chip
          key={`i-${f.name}`}
          label={`📎 ${f.name}`}
          onRemove={() => removeInline(f.name)}
          color="border-violet-500/40 bg-violet-950/30 text-violet-300"
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 3: KnowledgeSourceModal.tsx**

```tsx
"use client";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { customerApi, type CustomerSummary } from "@/features/knowledge/lib/customer-api";
import { transcriptsApi, type MeetingTranscript } from "@/features/knowledge/lib/transcripts-api";
import type { KnowledgeSelection } from "./types";

interface Props {
  open: boolean;
  onClose: () => void;
  initial: KnowledgeSelection;
  onApply: (next: KnowledgeSelection) => void;
}

function ListItem({
  label, sublabel, checked, onToggle,
}: { label: string; sublabel?: string; checked: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className={`w-full text-left px-3 py-2 rounded border transition-colors ${
        checked
          ? "bg-blue-950/40 border-blue-500/50 text-white"
          : "bg-[#0B1120] border-[#2d3136] text-gray-300 hover:border-blue-500/30"
      }`}
    >
      <div className="text-sm truncate">{label}</div>
      {sublabel && <div className="text-[10px] text-gray-500 truncate mt-0.5">{sublabel}</div>}
    </button>
  );
}

export function KnowledgeSourceModal({ open, onClose, initial, onApply }: Props) {
  const [selection, setSelection] = useState<KnowledgeSelection>(initial);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [shared, setShared] = useState<CustomerSummary[]>([]);
  const [transcripts, setTranscripts] = useState<MeetingTranscript[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState({ customers: "", shared: "", transcripts: "" });

  useEffect(() => {
    if (!open) return;
    setSelection(initial);
    setLoading(true);
    Promise.all([
      customerApi.list("customers").then((r) => setCustomers(r.customers)).catch(() => {}),
      customerApi.list("shared").then((r) => setShared(r.customers)).catch(() => {}),
      transcriptsApi.list({ limit: 100 }).then((r) => setTranscripts(r.transcripts)).catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [open]);

  const toggle = (field: "customerHubs" | "sharedHubs" | "transcriptIds", item: string) => {
    setSelection((prev) => {
      const has = prev[field].includes(item);
      return { ...prev, [field]: has ? prev[field].filter((x) => x !== item) : [...prev[field], item] };
    });
  };

  const filtered = {
    customers: customers.filter((c) => c.name.toLowerCase().includes(search.customers.toLowerCase())),
    shared: shared.filter((c) => c.name.toLowerCase().includes(search.shared.toLowerCase())),
    transcripts: transcripts.filter((t) => t.title.toLowerCase().includes(search.transcripts.toLowerCase())),
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-[#1a1d21] border-[#2d3136] text-white max-w-4xl">
        <DialogHeader>
          <DialogTitle>Wissensquellen wählen</DialogTitle>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-gray-400 py-12 text-center">Lade Quellen …</p>
        ) : (
          <Tabs defaultValue="customers" className="mt-2">
            <TabsList>
              <TabsTrigger value="customers">Kunden ({filtered.customers.length})</TabsTrigger>
              <TabsTrigger value="shared">Shared Hubs ({filtered.shared.length})</TabsTrigger>
              <TabsTrigger value="transcripts">Transcripts ({filtered.transcripts.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="customers" className="space-y-2 mt-3 max-h-[420px] overflow-y-auto">
              <Input value={search.customers} onChange={(e) => setSearch({ ...search, customers: e.target.value })} placeholder="Kunden filtern…" className="mb-2" />
              {filtered.customers.map((c) => (
                <ListItem
                  key={c.slug}
                  label={c.name}
                  sublabel={`${c.chunk_count} chunks${c.bc_version ? ` · BC ${c.bc_version}` : ""}`}
                  checked={selection.customerHubs.includes(c.slug)}
                  onToggle={() => toggle("customerHubs", c.slug)}
                />
              ))}
              {filtered.customers.length === 0 && <p className="text-xs text-gray-500 italic py-4 text-center">Keine Kunden gefunden.</p>}
            </TabsContent>

            <TabsContent value="shared" className="space-y-2 mt-3 max-h-[420px] overflow-y-auto">
              <Input value={search.shared} onChange={(e) => setSearch({ ...search, shared: e.target.value })} placeholder="Shared Hubs filtern…" className="mb-2" />
              {filtered.shared.map((c) => (
                <ListItem
                  key={c.slug}
                  label={c.name}
                  sublabel={`${c.chunk_count} chunks`}
                  checked={selection.sharedHubs.includes(c.slug)}
                  onToggle={() => toggle("sharedHubs", c.slug)}
                />
              ))}
            </TabsContent>

            <TabsContent value="transcripts" className="space-y-2 mt-3 max-h-[420px] overflow-y-auto">
              <Input value={search.transcripts} onChange={(e) => setSearch({ ...search, transcripts: e.target.value })} placeholder="Im Transcript-Titel suchen…" className="mb-2" />
              {filtered.transcripts.map((t) => {
                const date = t.occurred_at ? new Date(t.occurred_at).toLocaleDateString("de-DE") : "—";
                const customer = t.customer_slug ? customers.find((c) => c.slug === t.customer_slug)?.name ?? t.customer_slug : "kein Kunde";
                return (
                  <ListItem
                    key={t.id}
                    label={t.title}
                    sublabel={`${customer} · ${date} · ${t.chunk_count} chunks · ${t.index_status}`}
                    checked={selection.transcriptIds.includes(t.id)}
                    onToggle={() => toggle("transcriptIds", t.id)}
                  />
                );
              })}
              {filtered.transcripts.length === 0 && <p className="text-xs text-gray-500 italic py-4 text-center">Keine Transcripte gefunden.</p>}
            </TabsContent>
          </Tabs>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Abbrechen</Button>
          <Button onClick={() => { onApply(selection); onClose(); }}>Übernehmen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 4: KnowledgeSourcePicker.tsx**

```tsx
"use client";
import { useEffect, useState, useMemo } from "react";
import { Button } from "@/shared/components/ui/button";
import { customerApi, type CustomerSummary } from "@/features/knowledge/lib/customer-api";
import { transcriptsApi, type MeetingTranscript } from "@/features/knowledge/lib/transcripts-api";
import { KnowledgeSourceChips } from "./KnowledgeSourceChips";
import { KnowledgeSourceModal } from "./KnowledgeSourceModal";
import type { KnowledgeSelection } from "./types";

interface Props {
  value: KnowledgeSelection;
  onChange: (next: KnowledgeSelection) => void;
  topK?: number;
}

const AVG_CHUNK_TOKENS = 500;

export function KnowledgeSourcePicker({ value, onChange, topK = 5 }: Props) {
  const [open, setOpen] = useState(false);
  const [hubs, setHubs] = useState<CustomerSummary[]>([]);
  const [transcripts, setTranscripts] = useState<MeetingTranscript[]>([]);

  useEffect(() => {
    Promise.all([
      customerApi.list("customers").then((r) => r.customers).catch(() => []),
      customerApi.list("shared").then((r) => r.customers).catch(() => []),
    ]).then(([c, s]) => setHubs([...c, ...s]));
    transcriptsApi.list({ limit: 100 }).then((r) => setTranscripts(r.transcripts)).catch(() => {});
  }, []);

  const hubNames = useMemo(() => {
    const m = new Map<string, string>();
    hubs.forEach((h) => m.set(h.slug, h.name));
    return m;
  }, [hubs]);

  const transcriptTitles = useMemo(() => {
    const m = new Map<string, string>();
    transcripts.forEach((t) => m.set(t.id, t.title));
    return m;
  }, [transcripts]);

  const totalChips = value.customerHubs.length + value.sharedHubs.length + value.transcriptIds.length + value.inlineFiles.length;

  // Token-Schätzung
  const estimatedTokens =
    (value.customerHubs.length + value.sharedHubs.length + value.transcriptIds.length) * topK * AVG_CHUNK_TOKENS +
    value.inlineFiles.reduce((s, f) => s + f.tokens, 0);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-300">🧠 Knowledge Base {totalChips > 0 && <span className="ml-1 text-[10px] text-slate-500">({totalChips})</span>}</span>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)} className="h-7 text-xs">
          Quellen wählen…
        </Button>
      </div>

      {totalChips > 0 && (
        <KnowledgeSourceChips
          value={value}
          hubNames={hubNames}
          transcriptTitles={transcriptTitles}
          onChange={onChange}
        />
      )}

      {totalChips > 0 && (
        <p className={`text-[10px] ${estimatedTokens > 50000 ? "text-red-400" : estimatedTokens > 30000 ? "text-amber-400" : "text-slate-500"}`}>
          ~{estimatedTokens.toLocaleString("de-DE")} Tokens (Schätzung)
        </p>
      )}

      <KnowledgeSourceModal
        open={open}
        onClose={() => setOpen(false)}
        initial={value}
        onApply={onChange}
      />
    </div>
  );
}
```

- [ ] **Step 5: index.ts**

```typescript
export { KnowledgeSourcePicker } from "./KnowledgeSourcePicker";
export type { KnowledgeSelection } from "./types";
export { EMPTY_SELECTION } from "./types";
```

- [ ] **Step 6: Commit**

```bash
git add shared/components/knowledge-source-picker/
git commit -m "feat(picker): knowledge-source-picker component (modal + chips + token estimate)"
```

---

## Task 4: Doc-Generator API extension

**Files:**
- Modify: `app/api/doc-generator/route.ts`
- Modify: `features/doc-generator/lib/types.ts`

- [ ] **Step 1: Extend types**

In `features/doc-generator/lib/types.ts`, add (search for `DocGeneratorRequest` and `DocGeneratorResponse`):

```typescript
import type { KnowledgeSelection } from "@/shared/components/knowledge-source-picker/types";

// extend the existing DocGeneratorRequest interface with:
//   knowledgeSelection?: KnowledgeSelection;
//   searchHint?: string;
//   topK?: number;
//
// extend the existing DocGeneratorResponse interface with:
//   usedSources?: Array<{ source: string; object: string | null; type: string | null; score: number; originIndex: string; contentSnippet: string }>;
```

Read the actual types.ts content first and add fields without breaking existing usage. If the types are simple object shapes, append properties; if they're already imported elsewhere with strict typing, the new fields must be `?` optional.

- [ ] **Step 2: Modify the API route**

In `app/api/doc-generator/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { getBRDSystemPrompt, getSVDSystemPrompt } from "@/features/doc-generator/lib/prompts";
import type { DocGeneratorRequest } from "@/features/doc-generator/lib/types";
import { loadCustomerAccess } from "@/shared/lib/auth/customer-access";
import { buildKnowledgeRagBlock } from "@/shared/lib/rag/knowledge-source-rag";

export async function POST(request: NextRequest) {
    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    try {
        const body = (await request.json()) as DocGeneratorRequest;
        const {
            documentType, model, workItems, context, projectName, template,
            knowledgeSelection, searchHint, topK,
        } = body as DocGeneratorRequest & {
            knowledgeSelection?: import("@/shared/components/knowledge-source-picker/types").KnowledgeSelection;
            searchHint?: string;
            topK?: number;
        };

        if (!documentType || !["brd", "svd"].includes(documentType)) {
            return NextResponse.json({ success: false, error: "documentType must be 'brd' or 'svd'" }, { status: 400 });
        }
        if (!model) {
            return NextResponse.json({ success: false, error: "model is required" }, { status: 400 });
        }

        const systemPrompt = documentType === "brd" ? getBRDSystemPrompt() : getSVDSystemPrompt();

        let userMessage = "";
        if (projectName) userMessage += `## Projekt: ${projectName}\n\n`;

        if (workItems && workItems.length > 0) {
            userMessage += "## Azure DevOps Work Items\n\n";
            for (const wi of workItems) {
                userMessage += `### ${wi.fields?.["System.WorkItemType"] || "Work Item"} #${wi.id}: ${wi.fields?.["System.Title"] || "Ohne Titel"}\n`;
                userMessage += `- **Status:** ${wi.fields?.["System.State"] || "Unbekannt"}\n`;
                if (wi.fields?.["System.AssignedTo"]?.displayName) userMessage += `- **Zugewiesen an:** ${wi.fields["System.AssignedTo"].displayName}\n`;
                if (wi.fields?.["System.IterationPath"]) userMessage += `- **Iteration:** ${wi.fields["System.IterationPath"]}\n`;
                if (wi.fields?.["System.AreaPath"]) userMessage += `- **Area:** ${wi.fields["System.AreaPath"]}\n`;
                if (wi.fields?.["System.Tags"]) userMessage += `- **Tags:** ${wi.fields["System.Tags"]}\n`;
                if (wi.fields?.["System.Description"]) userMessage += `- **Beschreibung:**\n${wi.fields["System.Description"]}\n`;
                userMessage += "\n";
            }
        }
        if (context) userMessage += `## Zusätzlicher Kontext\n\n${context}\n\n`;
        if (template) userMessage += `## Vorlage / Template-Vorgabe\n\nBitte verwende folgende Vorlage als Grundstruktur und fülle sie mit den oben genannten Informationen:\n\n${template}\n\n`;

        // ── Knowledge-Source RAG injection ─────────────────────────────────
        let usedSources: Awaited<ReturnType<typeof buildKnowledgeRagBlock>>["usedSources"] = [];
        const totalSelected =
          (knowledgeSelection?.customerHubs.length ?? 0) +
          (knowledgeSelection?.sharedHubs.length ?? 0) +
          (knowledgeSelection?.transcriptIds.length ?? 0) +
          (knowledgeSelection?.inlineFiles.length ?? 0);

        if (knowledgeSelection && totalSelected > 0) {
            const access = await loadCustomerAccess();
            if (!access.ok) return access.response;

            const queryParts: string[] = [];
            if (projectName) queryParts.push(projectName);
            if (workItems) workItems.slice(0, 5).forEach((wi) => {
                const title = wi.fields?.["System.Title"];
                if (title) queryParts.push(String(title));
            });
            if (context) queryParts.push(context.slice(0, 500));
            if (searchHint) queryParts.push(searchHint);
            const ragQuery = queryParts.join(" | ").slice(0, 500) || `${documentType} document`;

            try {
                const rag = await buildKnowledgeRagBlock({
                    selection: knowledgeSelection,
                    query: ragQuery,
                    topK,
                    accessCtx: access.ctx,
                });
                if (rag.promptBlock) userMessage += `\n${rag.promptBlock}\n`;
                usedSources = rag.usedSources;
            } catch (e: any) {
                return NextResponse.json({ success: false, error: e.message ?? "RAG failed" }, { status: 403 });
            }
        }

        if (!userMessage.trim()) {
            userMessage = documentType === "brd"
                ? "Erstelle ein allgemeines BRD-Template für eine Business Central Anpassung. Fülle die Struktur mit Platzhaltern und Beispieldaten."
                : "Erstelle ein allgemeines SVD-Template für eine Business Central Lösung. Fülle die Struktur mit Platzhaltern und Beispielen.";
        }

        userMessage += `\n\nErstelle nun das vollständige ${documentType === "brd" ? "Business Requirements Document (BRD)" : "Solution Verification Document (SVD)"}.`;

        const messages = [{ role: "user" as const, content: userMessage }];
        const completion = await generateCompletion(model, messages, systemPrompt);

        return NextResponse.json({
            success: true,
            document: completion,
            documentType,
            projectName: projectName || "Unbenanntes Projekt",
            usedSources,
        });
    } catch (error: unknown) {
        console.error("Doc Generator Error:", error);
        const message = error instanceof Error ? error.message : "Failed to generate document";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}
```

- [ ] **Step 3: Commit**

```bash
git add app/api/doc-generator/route.ts features/doc-generator/lib/types.ts
git commit -m "feat(doc-generator): API accepts knowledgeSelection + searchHint + topK; returns usedSources"
```

---

## Task 5: Inline upload-transcript proxy

**Files:**
- Create: `app/api/doc-generator/upload-transcript/route.ts`

When the dashboard's inline-upload runs with `persist=true`, this proxies to `/api/knowledge-base/transcripts` and returns `{ transcript_id }`. With `persist=false`, it parses + tokenizes locally and returns `{ rawText, tokens, name }` for in-memory use as an `inlineFile` in the selection (NOT persisted, NOT indexed).

- [ ] **Step 1: Implementation**

```typescript
// app/api/doc-generator/upload-transcript/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { loadCustomerAccess } from "@/shared/lib/auth/customer-access";
import { parseTranscriptInput } from "@/features/knowledge/lib/ingestion/transcript-parser";
import { insertTranscript, type TranscriptSourceType } from "@/shared/lib/db/transcripts-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { ingestTranscript } from "@/shared/lib/ingestion/transcript-ingest";
import { MEETING_TRANSCRIPTS_SHARED_INDEX } from "@/shared/lib/azure/transcript-index-schema";

const MAX_INLINE_TOKENS = 8000;

function approxTokens(s: string): number {
  return Math.ceil(s.length / 3.5);
}

function inferSourceType(filename: string | null, declared: string | null): TranscriptSourceType {
  const lower = (filename ?? "").toLowerCase();
  if (lower.endsWith(".vtt")) return "vtt";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".md")) return "md";
  if (declared && ["vtt", "docx", "md", "paste"].includes(declared)) return declared as TranscriptSourceType;
  return "paste";
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    const access = await loadCustomerAccess();
    if (!access.ok) return access.response;

    const ct = req.headers.get("content-type") ?? "";
    let persist = false;
    let title = "";
    let customer_slug: string | null = null;
    let occurred_at: string | null = null;
    let source_type: TranscriptSourceType = "paste";
    let original_filename: string | null = null;
    let buffer: Buffer | null = null;
    let raw_text = "";

    if (ct.includes("multipart/form-data")) {
        const fd = await req.formData();
        persist = String(fd.get("persist") ?? "true") === "true";
        title = String(fd.get("title") ?? "");
        const cs = fd.get("customer_slug");
        customer_slug = cs === null || cs === "" ? null : String(cs);
        const occ = fd.get("occurred_at");
        occurred_at = occ === null || occ === "" ? null : String(occ);
        const declaredType = fd.get("source_type") ? String(fd.get("source_type")) : null;
        const file = fd.get("file") as File | null;
        if (file) {
            original_filename = file.name;
            buffer = Buffer.from(await file.arrayBuffer());
            source_type = inferSourceType(file.name, declaredType);
            if (source_type !== "docx") raw_text = buffer.toString("utf8");
        } else {
            raw_text = String(fd.get("raw_text") ?? "");
            source_type = inferSourceType(null, declaredType);
        }
    } else {
        const body = await req.json();
        persist = body.persist !== false;
        title = body.title ?? "";
        customer_slug = body.customer_slug ?? null;
        occurred_at = body.occurred_at ?? null;
        source_type = inferSourceType(null, body.source_type ?? null);
        raw_text = body.raw_text ?? "";
    }

    if (!raw_text && !buffer) {
        return NextResponse.json({ error: "raw_text or file required" }, { status: 400 });
    }

    // ── Persist path ────────────────────────────────────────────────────────
    if (persist) {
        if (!title.trim()) return NextResponse.json({ error: "title required" }, { status: 400 });

        let index_name: string;
        if (customer_slug === null) {
            index_name = MEETING_TRANSCRIPTS_SHARED_INDEX;
        } else {
            const customer = await getCustomerBySlug(customer_slug);
            if (!customer) return NextResponse.json({ error: `customer '${customer_slug}' not found` }, { status: 404 });
            const allowed = access.ctx.isAdmin || access.ctx.allowed === "*" || (access.ctx.allowed as string[]).includes(customer_slug);
            if (!allowed) return NextResponse.json({ error: `Access denied to '${customer_slug}'` }, { status: 403 });
            index_name = customer.primary_index;
        }

        // For DOCX uploads we need the parsed text in the row; for vtt/md/paste raw_text already holds it.
        let storedRawText = raw_text;
        if (source_type === "docx" && buffer) {
            const parsed = await parseTranscriptInput({ source_type: "docx", buffer });
            storedRawText = parsed.rawText;
        }

        const { id } = await insertTranscript({
            title,
            customer_slug,
            index_name,
            occurred_at,
            source_type,
            original_filename,
            raw_text: storedRawText,
            uploaded_by: access.ctx.email,
        });
        void ingestTranscript(id).catch((e) => console.error(`[upload-transcript proxy] ingest failed for ${id}:`, e));
        return NextResponse.json({ persist: true, transcript_id: id, status: "pending" }, { status: 202 });
    }

    // ── Inline path (no persist) ────────────────────────────────────────────
    const parsed = await parseTranscriptInput({
        source_type,
        text: raw_text || undefined,
        buffer: buffer ?? undefined,
    });
    const text = parsed.rawText;
    const tokens = approxTokens(text);
    if (tokens > MAX_INLINE_TOKENS) {
        return NextResponse.json({
            error: `Datei zu groß für Inline-Inject (${tokens} Tokens, max ${MAX_INLINE_TOKENS}). Bitte als persistentes Transcript hochladen.`,
        }, { status: 413 });
    }
    return NextResponse.json({
        persist: false,
        rawText: text,
        tokens,
        name: original_filename ?? title ?? "inline.txt",
    });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/doc-generator/upload-transcript/route.ts
git commit -m "feat(doc-generator): inline transcript-upload proxy (persist or inline-inject)"
```

---

## Task 6: Doc-generator-dashboard wiring

**Files:**
- Modify: `features/doc-generator/components/doc-generator-dashboard.tsx`

This is the most user-facing change. Add four things to the existing dashboard without breaking anything:

1. **Knowledge-Source-Picker section** in the sidebar (after the DevOps-Projekt selector, before the Work Items list).
2. **Inline-Upload-Button** ("+ Transcript hochladen") below the picker chips, opening a small inline-upload dialog.
3. **Pass `knowledgeSelection`/`searchHint`/`topK` to the API** in `handleGenerate`.
4. **„Verwendete Quellen"-Panel** below the generated document, with a „Mit erweiterter Suche neu generieren"-Button that opens a Suchhinweis-Input + topK-Slider + re-generate.

- [ ] **Step 1: Read current dashboard**

```bash
wc -l features/doc-generator/components/doc-generator-dashboard.tsx
grep -n "handleGenerate\|return (\|sidebarWidth\|generatedDocument" features/doc-generator/components/doc-generator-dashboard.tsx | head -20
```

- [ ] **Step 2: Add imports + state**

Near the existing imports add:

```typescript
import { KnowledgeSourcePicker, EMPTY_SELECTION, type KnowledgeSelection } from "@/shared/components/knowledge-source-picker";
import type { SourceHit } from "@/shared/lib/rag/knowledge-source-rag";
```

(Note: `SourceHit` is the structured used-sources entry. If TS forbids import-from-server-lib in a client component, locally redeclare the same shape — same fields, no DB import.)

In the component body (alongside the existing `useState` declarations), add:

```typescript
const [knowledgeSelection, setKnowledgeSelection] = useState<KnowledgeSelection>(EMPTY_SELECTION);
const [topK, setTopK] = useState(5);
const [searchHint, setSearchHint] = useState("");
const [showRegenerateForm, setShowRegenerateForm] = useState(false);
const [usedSources, setUsedSources] = useState<SourceHit[]>([]);
const [showInlineUpload, setShowInlineUpload] = useState(false);
const [inlineUploading, setInlineUploading] = useState(false);
```

Plus: extend `canGenerate` to also be `true` if `knowledgeSelection` has any items:

```typescript
const totalKnowledge =
  knowledgeSelection.customerHubs.length +
  knowledgeSelection.sharedHubs.length +
  knowledgeSelection.transcriptIds.length +
  knowledgeSelection.inlineFiles.length;

const canGenerate = !generating && (
  selectedWorkItemIds.size > 0 ||
  additionalContext.trim().length > 0 ||
  totalKnowledge > 0
);
```

- [ ] **Step 3: Add picker section in sidebar**

In the JSX, find the section where the DevOps project selector ends (look for the `</div>` after the project select). Insert before the "Work Items List" comment:

```tsx
{/* Knowledge-Source-Picker */}
<div className="px-4 py-3 border-b border-slate-700">
    <KnowledgeSourcePicker value={knowledgeSelection} onChange={setKnowledgeSelection} topK={topK} />
    <button
        onClick={() => setShowInlineUpload(true)}
        className="mt-2 text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1"
    >
        + Transcript hochladen
    </button>
</div>
```

- [ ] **Step 4: Wire `handleGenerate` to send knowledgeSelection**

Modify the existing `handleGenerate` body (only the fetch-body-construction):

```typescript
body: JSON.stringify({
    documentType: docType,
    model: selectedModel,
    workItems: selectedItems.length > 0 ? selectedItems : undefined,
    context: additionalContext || undefined,
    projectName: projectName || undefined,
    template: showTemplateInput && customTemplate ? customTemplate : undefined,
    knowledgeSelection: totalKnowledge > 0 ? knowledgeSelection : undefined,
    searchHint: searchHint || undefined,
    topK,
}),
```

And after the response is processed, capture `usedSources`:

```typescript
const data: DocGeneratorResponse = await res.json();
if (data.success && data.document) {
    setGeneratedDocument(data.document);
    setUsedSources((data as any).usedSources ?? []);  // typed via 'as any' if response type isn't extended; safer to extend the type
    setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
}
```

- [ ] **Step 5: Used-sources panel + re-generate button**

Find the JSX section that renders `generatedDocument` (look for `ref={resultRef}` or similar). After the rendered document, add:

```tsx
{generatedDocument && usedSources.length > 0 && (
    <div className="mt-8 rounded-lg border border-slate-700 bg-slate-900/50 p-4 space-y-2">
        <h3 className="text-sm font-semibold text-slate-200">📚 Verwendete Quellen ({usedSources.length})</h3>
        <ul className="space-y-1 text-xs text-slate-400">
            {usedSources.map((s, i) => (
                <li key={i} className="flex items-start gap-2">
                    <span className="text-slate-500">•</span>
                    <span>
                        <span className="text-slate-300">[{s.source}{s.object ? ` — ${s.object}` : ""}]</span>
                        <span className="ml-2 text-slate-500">Score {s.score.toFixed(2)} · {s.originIndex}</span>
                        <div className="text-slate-500 italic mt-0.5 truncate max-w-xl">{s.contentSnippet}…</div>
                    </span>
                </li>
            ))}
        </ul>
        <button
            onClick={() => setShowRegenerateForm((v) => !v)}
            className="mt-2 text-xs text-cyan-400 hover:text-cyan-300"
        >
            {showRegenerateForm ? "Abbrechen" : "Mit erweiterter Suche neu generieren ▾"}
        </button>
        {showRegenerateForm && (
            <div className="space-y-2 pt-2 border-t border-slate-700">
                <div>
                    <label className="text-[10px] text-slate-400">Suchhinweis (optional)</label>
                    <input
                        value={searchHint}
                        onChange={(e) => setSearchHint(e.target.value)}
                        placeholder="z.B. 'Approval-Workflow', 'Posting-Setup'..."
                        className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                    />
                </div>
                <div>
                    <label className="text-[10px] text-slate-400">Treffer pro Quelle: {topK}</label>
                    <input
                        type="range"
                        min={1}
                        max={20}
                        value={topK}
                        onChange={(e) => setTopK(Number(e.target.value))}
                        className="w-full"
                    />
                </div>
                <button
                    onClick={() => { setShowRegenerateForm(false); void handleGenerate(); }}
                    className="w-full bg-cyan-600 hover:bg-cyan-500 text-white text-xs px-3 py-1.5 rounded"
                >
                    Neu generieren
                </button>
            </div>
        )}
    </div>
)}
```

- [ ] **Step 6: Inline-Upload Dialog**

After the existing `<Dialog>` (likely near end of component), add:

```tsx
{showInlineUpload && (
    <Dialog open={showInlineUpload} onOpenChange={(o) => { if (!o) setShowInlineUpload(false); }}>
        <DialogContent className="bg-slate-900 border-slate-700 text-white max-w-xl">
            <DialogHeader>
                <DialogTitle>Transcript hochladen</DialogTitle>
                <DialogDescription className="text-slate-400">
                    Persistierte Uploads stehen in zukünftigen Generierungen wieder zur Verfügung.
                    Inline-Mode injiziert den Text einmalig in den Prompt (max 8k Tokens).
                </DialogDescription>
            </DialogHeader>
            <InlineUploadForm
                onClose={() => setShowInlineUpload(false)}
                onPersisted={(transcriptId) => {
                    setShowInlineUpload(false);
                    setKnowledgeSelection({ ...knowledgeSelection, transcriptIds: [...knowledgeSelection.transcriptIds, transcriptId] });
                }}
                onInline={(file) => {
                    setShowInlineUpload(false);
                    setKnowledgeSelection({ ...knowledgeSelection, inlineFiles: [...knowledgeSelection.inlineFiles, file] });
                }}
            />
        </DialogContent>
    </Dialog>
)}
```

Then add an `InlineUploadForm` sub-component at the bottom of the file (helper, not exported):

```tsx
function InlineUploadForm({
    onClose, onPersisted, onInline,
}: {
    onClose: () => void;
    onPersisted: (id: string) => void;
    onInline: (f: { name: string; rawText: string; tokens: number }) => void;
}) {
    const [persist, setPersist] = useState(true);
    const [title, setTitle] = useState("");
    const [pasteText, setPasteText] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submit = async () => {
        setBusy(true); setError(null);
        try {
            const fd = new FormData();
            fd.append("persist", String(persist));
            if (title) fd.append("title", title);
            if (file) fd.append("file", file);
            else fd.append("raw_text", pasteText);
            const res = await fetch("/api/doc-generator/upload-transcript", { method: "POST", body: fd });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
            if (data.persist) onPersisted(data.transcript_id);
            else onInline({ name: data.name, rawText: data.rawText, tokens: data.tokens });
        } catch (e: any) {
            setError(e.message ?? "Upload fehlgeschlagen");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3">
            <div className="flex items-center gap-2">
                <input type="checkbox" id="persist" checked={persist} onChange={(e) => setPersist(e.target.checked)} />
                <label htmlFor="persist" className="text-sm text-slate-200">Zum dauerhaften Wissen hinzufügen</label>
            </div>
            {persist && (
                <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Titel (Pflicht)"
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm"
                />
            )}
            <input type="file" accept=".vtt,.docx,.md,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="…oder Text einfügen"
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-sm min-h-[120px]"
                disabled={!!file}
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <div className="flex gap-2 justify-end">
                <Button variant="ghost" onClick={onClose}>Abbrechen</Button>
                <Button onClick={submit} disabled={busy || (!file && !pasteText.trim())}>
                    {busy ? "Lade hoch…" : "Hochladen"}
                </Button>
            </div>
        </div>
    );
}
```

Add the necessary imports for `Dialog`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription` (some may already exist in the file).

- [ ] **Step 7: TS-check + commit**

```bash
export PATH="/c/Program Files/nodejs:$PATH"
npx tsc --noEmit --skipLibCheck 2>&1 | grep -E "doc-generator-dashboard|doc-generator/route" | head
git add features/doc-generator/components/doc-generator-dashboard.tsx
git commit -m "feat(doc-generator): wire knowledge-source-picker + inline upload + used-sources panel"
```

---

## Task 7: PR + prod deploy

- [ ] **Step 1: Run all tests**

```bash
npm test 2>&1 | tail -5
```

Expected: green (the new code adds no tests; existing tests should not regress).

- [ ] **Step 2: Push**

```bash
git push -u origin feature/doc-rag-kundenhub-m3
```

- [ ] **Step 3: PR**

```bash
gh pr create --title "feat(doc-generator): M3 — Knowledge-Source-Picker + RAG-Wiring (#142)" --body "$(cat <<'EOF'
## Summary

M3 of the Doc-RAG Kundenhub feature (closes Issue #142). Connects M1+M2 to the Doc Generator: ein Picker im Sidebar wählt Customer Hubs / Shared Hubs / Transcripts; bei „Generieren" wird federated RAG-Kontext in den Prompt injiziert; im Output sind die Quellen sichtbar; mit „Mit erweiterter Suche neu generieren" lässt sich die Auswahl nachschärfen.

## What landed

- `shared/lib/azure/index-manager.ts` — federatedSearch akzeptiert `filterByIndex` Map
- `shared/lib/rag/knowledge-source-rag.ts` — Resolver + Federated-Search-Wrapper + Format
- `shared/components/knowledge-source-picker/*` — Picker, Modal (3 Tabs), Chips, Token-Schätzung
- `app/api/doc-generator/route.ts` — nimmt `knowledgeSelection`, `searchHint`, `topK`; gibt `usedSources` zurück
- `app/api/doc-generator/upload-transcript/route.ts` — Inline-Upload-Proxy (persist|inline)
- `features/doc-generator/components/doc-generator-dashboard.tsx` — Picker-Section, Inline-Upload, „Verwendete Quellen"-Panel, Re-Generate-Button

## Spec & plan

- Spec: docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md
- Plan: docs/superpowers/plans/2026-04-28-doc-rag-kundenhub-m3.md

## Test plan

- [ ] Ein Kundenhub picken + Generieren → Output enthält Hub-Chunks zitiert mit `[Quelle: …]`
- [ ] Shared Hub + Transcript kombinieren → beide tauchen in „Verwendete Quellen" auf
- [ ] „Mit erweiterter Suche neu generieren" mit Suchhinweis → topK-Slider hochziehen → erneut generieren
- [ ] Inline-Upload: kleines VTT/Markdown ≤ 8k Tokens → erscheint als Chip 📎 + ist im Generierungs-Output zitiert
- [ ] Permission: non-admin sieht im Picker nur erlaubte Hubs (Filter passiert serverseitig)

## Migration

Keine — alle Daten bestehen seit M1+M2.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 4: Wait + merge + prod deploy**

```bash
# wait for CI
sleep 120
gh pr view --json mergeable,statusCheckRollup
gh pr merge --squash
gh workflow run deploy.yml -f environment=production
```

Damit ist Issue #142 abgehakt: Doc-Generator kann Kundenhubs, Shared Hubs und Meeting-Transcripte als RAG-Quellen nutzen.
