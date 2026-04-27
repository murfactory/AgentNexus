# Doc-RAG Kundenhub & Transcript — M1 Datenfundament Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Datenfundament für Meeting-Transcripte: DB-Tabelle, Ingestion-Pipeline (VTT/DOCX/MD/paste → Chunks → Index), CRUD-API. Headless deployable; M2/M3 bauen darauf auf.

**Architecture:** SQL-Tabelle `MeetingTranscripts` als Single-Source-of-Truth. Chunks landen je nach `customer_slug` entweder im Customer-Primary-Index (mit `metadata_type='transcript_chunk'`) oder im neuen globalen Index `meeting-transcripts-shared`. Async Ingest fire-and-forget vom POST-Endpoint mit Status-Polling via GET. Auto-Summary via Foundry GPT-5.4-mini als zusätzlicher Index-Chunk mit Score-Boost. Permission erbt von `requireCustomerAccess` für customer-bound Transcripte, fällt auf Knowledge-Tile-Read für kunden-lose.

**Tech Stack:** Next.js 15 API Routes, Azure SQL via mssql, Azure AI Search, Azure OpenAI Embeddings (`text-embedding-3-large`), Foundry für Summary, Vitest für Pure-Function-Tests.

**Spec:** `docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md`

**Branch:** `feature/doc-rag-kundenhub` (worktree `.worktrees/doc-rag-kundenhub`)

---

## File Structure

| File | Responsibility |
|---|---|
| `shared/lib/db/migrations/035_meeting_transcripts.sql` (NEW) | DDL für `MeetingTranscripts` Tabelle + Indices |
| `shared/lib/db/transcripts-client.ts` (NEW) | Pure CRUD-Funktionen: `insertTranscript`, `getTranscriptById`, `listTranscripts`, `patchTranscript`, `deleteTranscript`, `setTranscriptIndexStatus` |
| `features/knowledge/lib/ingestion/transcript-parser.ts` (NEW) | VTT-Parser → `Cue[]`; Adapter für DOCX/MD/paste-text → `string` |
| `features/knowledge/lib/ingestion/__tests__/transcript-parser.test.ts` (NEW) | Unit-Tests VTT-Parser |
| `features/knowledge/lib/ingestion/transcript-chunker.ts` (NEW) | Speaker-basiertes Chunking + plain-text Fixed-Size-Chunking |
| `features/knowledge/lib/ingestion/__tests__/transcript-chunker.test.ts` (NEW) | Unit-Tests Chunker |
| `shared/lib/ingestion/transcript-ingest.ts` (NEW) | End-to-End-Pipeline: parse → chunk → embed → push → summary; status-management |
| `shared/lib/auth/transcript-access.ts` (NEW) | `requireTranscriptAccess(id, mode)` |
| `shared/lib/auth/__tests__/transcript-access.test.ts` (NEW) | Tests für Access-Logik |
| `shared/lib/azure/transcript-index-schema.ts` (NEW) | Schema-Definition + Provisioning-Helper für `meeting-transcripts-shared` |
| `app/api/knowledge-base/transcripts/route.ts` (NEW) | `GET` (list), `POST` (create + kick ingest) |
| `app/api/knowledge-base/transcripts/[id]/route.ts` (NEW) | `GET` (detail), `PATCH`, `DELETE` |
| `app/api/knowledge-base/transcripts/[id]/reindex/route.ts` (NEW) | `POST` reindex |
| `shared/lib/azure/index-manager.ts` (MODIFY) | Hinzufügen: `ensureMeetingTranscriptsSharedIndex()`, optional Customer-Index-Schema-Augmentation |
| `shared/lib/db/run-all-migrations.ts` (MODIFY, falls existiert) | Neue Migration eintragen |

**Test-Pattern:** Tests neben dem Modul unter `__tests__/*.test.ts` (existing convention, siehe `features/al-app-factory/lib/__tests__/`).

**Run-Tests:** `npm test -- <pattern>` aus dem Worktree-Root.

---

## Task 1: Migration `035_meeting_transcripts.sql`

**Files:**
- Create: `shared/lib/db/migrations/035_meeting_transcripts.sql`

- [ ] **Step 1: SQL schreiben**

```sql
-- Migration 035: MeetingTranscripts table for Doc-Generator RAG-Picker
-- See: docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md

IF OBJECT_ID('dbo.MeetingTranscripts', 'U') IS NULL
BEGIN
    CREATE TABLE MeetingTranscripts (
        id                    UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        title                 NVARCHAR(300)   NOT NULL,
        customer_slug         NVARCHAR(64)    NULL,
        index_name            NVARCHAR(128)   NOT NULL,
        occurred_at           DATETIME2       NULL,
        source_type           NVARCHAR(32)    NOT NULL,
        original_filename     NVARCHAR(500)   NULL,
        raw_text              NVARCHAR(MAX)   NOT NULL,
        summary               NVARCHAR(MAX)   NULL,
        summary_generated_at  DATETIME2       NULL,
        chunk_count           INT             NOT NULL DEFAULT 0,
        indexed_at            DATETIME2       NULL,
        index_status          NVARCHAR(16)    NOT NULL DEFAULT 'pending',
        index_error           NVARCHAR(MAX)   NULL,
        uploaded_by           NVARCHAR(255)   NOT NULL,
        created_at            DATETIME2       NOT NULL DEFAULT GETUTCDATE(),
        updated_at            DATETIME2       NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_MeetingTranscripts_Customer
            FOREIGN KEY (customer_slug) REFERENCES Customers(slug) ON DELETE SET NULL,
        CONSTRAINT CK_MeetingTranscripts_source_type
            CHECK (source_type IN ('vtt','docx','md','paste')),
        CONSTRAINT CK_MeetingTranscripts_index_status
            CHECK (index_status IN ('pending','indexing','ready','failed'))
    );

    CREATE INDEX IX_MeetingTranscripts_customer_slug ON MeetingTranscripts(customer_slug);
    CREATE INDEX IX_MeetingTranscripts_occurred_at   ON MeetingTranscripts(occurred_at DESC);
    CREATE INDEX IX_MeetingTranscripts_uploaded_by   ON MeetingTranscripts(uploaded_by);

    PRINT 'Created table MeetingTranscripts';
END
ELSE
BEGIN
    PRINT 'Table MeetingTranscripts already exists - skipped';
END
```

- [ ] **Step 2: Lokal gegen `nexus-prod` verifizieren** (per Memory `feedback_admin_users` + `reference_migrate_endpoint`)

```bash
# Optional: über Migration-Runner falls bereits aktiv
# Ansonsten manuell mit sqlcmd / Azure Data Studio:
# Verbindungsstring siehe .env.local AZURE_SQL_*
```

Erwartet: PRINT-Output `Created table MeetingTranscripts`.

- [ ] **Step 3: Commit**

```bash
git add shared/lib/db/migrations/035_meeting_transcripts.sql
git commit -m "feat(transcripts): migration 035 — MeetingTranscripts table"
```

---

## Task 2: DB-Client `transcripts-client.ts` — insert + getById

**Files:**
- Create: `shared/lib/db/transcripts-client.ts`

- [ ] **Step 1: Skeleton + Typen + insert + getById schreiben**

```typescript
import sql from "mssql";
import { getPool } from "./sql-client";

export type TranscriptSourceType = "vtt" | "docx" | "md" | "paste";
export type TranscriptIndexStatus = "pending" | "indexing" | "ready" | "failed";

export interface MeetingTranscript {
  id: string;
  title: string;
  customer_slug: string | null;
  index_name: string;
  occurred_at: string | null;
  source_type: TranscriptSourceType;
  original_filename: string | null;
  raw_text: string;
  summary: string | null;
  summary_generated_at: string | null;
  chunk_count: number;
  indexed_at: string | null;
  index_status: TranscriptIndexStatus;
  index_error: string | null;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export interface TranscriptInsert {
  title: string;
  customer_slug: string | null;
  index_name: string;
  occurred_at: string | null;
  source_type: TranscriptSourceType;
  original_filename: string | null;
  raw_text: string;
  uploaded_by: string;
}

export async function insertTranscript(input: TranscriptInsert): Promise<{ id: string }> {
  const pool = await getPool();
  const r = await pool.request()
    .input("title", sql.NVarChar(300), input.title)
    .input("customer_slug", sql.NVarChar(64), input.customer_slug)
    .input("index_name", sql.NVarChar(128), input.index_name)
    .input("occurred_at", sql.DateTime2, input.occurred_at)
    .input("source_type", sql.NVarChar(32), input.source_type)
    .input("original_filename", sql.NVarChar(500), input.original_filename)
    .input("raw_text", sql.NVarChar(sql.MAX), input.raw_text)
    .input("uploaded_by", sql.NVarChar(255), input.uploaded_by)
    .query(`
      INSERT INTO MeetingTranscripts
        (title, customer_slug, index_name, occurred_at, source_type,
         original_filename, raw_text, uploaded_by)
      OUTPUT INSERTED.id
      VALUES
        (@title, @customer_slug, @index_name, @occurred_at, @source_type,
         @original_filename, @raw_text, @uploaded_by)
    `);
  return { id: r.recordset[0].id };
}

export async function getTranscriptById(id: string): Promise<MeetingTranscript | null> {
  const pool = await getPool();
  const r = await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`SELECT TOP 1 * FROM MeetingTranscripts WHERE id = @id`);
  return r.recordset[0] ?? null;
}
```

- [ ] **Step 2: Commit**

```bash
git add shared/lib/db/transcripts-client.ts
git commit -m "feat(transcripts): db-client — insert + getById"
```

---

## Task 3: DB-Client — listTranscripts mit Filtern

**Files:**
- Modify: `shared/lib/db/transcripts-client.ts`

- [ ] **Step 1: list-Funktion ergänzen**

Anhängen an `transcripts-client.ts`:

```typescript
export interface TranscriptListFilter {
  customer_slug?: string | null; // null bedeutet "kunden-los"; undefined heisst kein Filter
  customer_slugs_in?: string[];  // Whitelist (für non-admin Permission-Filter)
  include_orphan?: boolean;      // wenn customer_slugs_in gesetzt, ob NULL-Transcripts auch rein dürfen
  from?: string;                 // ISO datetime, occurred_at >=
  to?: string;                   // ISO datetime, occurred_at <=
  q?: string;                    // Title-Substring, LIKE
  limit?: number;                // default 100
  offset?: number;               // default 0
}

export async function listTranscripts(f: TranscriptListFilter = {}): Promise<MeetingTranscript[]> {
  const pool = await getPool();
  const req = pool.request();

  const where: string[] = [];

  if (f.customer_slug !== undefined) {
    if (f.customer_slug === null) {
      where.push("customer_slug IS NULL");
    } else {
      req.input("cslug", sql.NVarChar(64), f.customer_slug);
      where.push("customer_slug = @cslug");
    }
  }

  if (f.customer_slugs_in && f.customer_slugs_in.length > 0) {
    const params = f.customer_slugs_in.map((s, i) => {
      req.input(`csi${i}`, sql.NVarChar(64), s);
      return `@csi${i}`;
    });
    const orphan = f.include_orphan ? " OR customer_slug IS NULL" : "";
    where.push(`(customer_slug IN (${params.join(",")})${orphan})`);
  } else if (f.include_orphan) {
    where.push("customer_slug IS NULL");
  }

  if (f.from) { req.input("from", sql.DateTime2, f.from); where.push("occurred_at >= @from"); }
  if (f.to)   { req.input("to",   sql.DateTime2, f.to);   where.push("occurred_at <= @to"); }
  if (f.q) {
    req.input("q", sql.NVarChar(300), `%${f.q}%`);
    where.push("title LIKE @q");
  }

  const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
  const offset = Math.max(f.offset ?? 0, 0);
  req.input("limit", sql.Int, limit);
  req.input("offset", sql.Int, offset);

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const r = await req.query(`
    SELECT * FROM MeetingTranscripts
    ${whereSql}
    ORDER BY ISNULL(occurred_at, created_at) DESC
    OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
  `);
  return r.recordset;
}
```

- [ ] **Step 2: Commit**

```bash
git add shared/lib/db/transcripts-client.ts
git commit -m "feat(transcripts): db-client — list with filters"
```

---

## Task 4: DB-Client — patch + delete + setStatus

**Files:**
- Modify: `shared/lib/db/transcripts-client.ts`

- [ ] **Step 1: patch + delete + setIndexStatus + setSummary + incrementChunkCount ergänzen**

```typescript
export interface TranscriptPatch {
  title?: string;
  customer_slug?: string | null;
  index_name?: string;       // wird vom Caller mitgesetzt wenn customer_slug change → reindex pfad
  occurred_at?: string | null;
  raw_text?: string;
}

export async function patchTranscript(id: string, p: TranscriptPatch): Promise<void> {
  const pool = await getPool();
  const req = pool.request().input("id", sql.UniqueIdentifier, id);
  const sets: string[] = [];
  if (p.title !== undefined)         { req.input("title", sql.NVarChar(300), p.title); sets.push("title=@title"); }
  if (p.customer_slug !== undefined) { req.input("cslug", sql.NVarChar(64), p.customer_slug); sets.push("customer_slug=@cslug"); }
  if (p.index_name !== undefined)    { req.input("iname", sql.NVarChar(128), p.index_name); sets.push("index_name=@iname"); }
  if (p.occurred_at !== undefined)   { req.input("occ", sql.DateTime2, p.occurred_at); sets.push("occurred_at=@occ"); }
  if (p.raw_text !== undefined)      { req.input("raw", sql.NVarChar(sql.MAX), p.raw_text); sets.push("raw_text=@raw"); }
  if (sets.length === 0) return;
  sets.push("updated_at=GETUTCDATE()");
  await req.query(`UPDATE MeetingTranscripts SET ${sets.join(", ")} WHERE id=@id`);
}

export async function deleteTranscript(id: string): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .query(`DELETE FROM MeetingTranscripts WHERE id=@id`);
}

export async function setIndexStatus(
  id: string,
  status: TranscriptIndexStatus,
  opts: { error?: string | null; chunkCount?: number; indexedAt?: string | null } = {},
): Promise<void> {
  const pool = await getPool();
  const req = pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .input("status", sql.NVarChar(16), status);
  const sets = ["index_status=@status", "updated_at=GETUTCDATE()"];
  if (opts.error !== undefined)      { req.input("err", sql.NVarChar(sql.MAX), opts.error); sets.push("index_error=@err"); }
  if (opts.chunkCount !== undefined) { req.input("cc",  sql.Int,               opts.chunkCount); sets.push("chunk_count=@cc"); }
  if (opts.indexedAt !== undefined)  { req.input("iat", sql.DateTime2,         opts.indexedAt); sets.push("indexed_at=@iat"); }
  await req.query(`UPDATE MeetingTranscripts SET ${sets.join(", ")} WHERE id=@id`);
}

export async function setSummary(id: string, summary: string): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input("id", sql.UniqueIdentifier, id)
    .input("s", sql.NVarChar(sql.MAX), summary)
    .query(`UPDATE MeetingTranscripts SET summary=@s, summary_generated_at=GETUTCDATE(), updated_at=GETUTCDATE() WHERE id=@id`);
}
```

- [ ] **Step 2: Commit**

```bash
git add shared/lib/db/transcripts-client.ts
git commit -m "feat(transcripts): db-client — patch, delete, status helpers"
```

---

## Task 5: VTT-Parser

**Files:**
- Create: `features/knowledge/lib/ingestion/transcript-parser.ts`
- Create: `features/knowledge/lib/ingestion/__tests__/transcript-parser.test.ts`

- [ ] **Step 1: Test schreiben (failing)**

```typescript
// features/knowledge/lib/ingestion/__tests__/transcript-parser.test.ts
import { describe, it, expect } from "vitest";
import { parseVtt } from "../transcript-parser";

describe("parseVtt", () => {
  it("parses Teams-style VTT with voice tags", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.000
<v Jonas Merfeld>Guten Morgen zusammen.</v>

00:00:04.500 --> 00:00:09.000
<v Anna Becker>Hallo Jonas, wie war dein Wochenende?</v>
`;
    const cues = parseVtt(vtt);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({
      speaker: "Jonas Merfeld",
      startSec: 1,
      endSec: 4,
      text: "Guten Morgen zusammen.",
    });
    expect(cues[1].speaker).toBe("Anna Becker");
  });

  it("falls back to 'Speaker: Text' pattern when no voice tag", () => {
    const vtt = `WEBVTT

00:01:23.456 --> 00:01:30.789
Jonas: Lass uns über die Anforderungen sprechen.
`;
    const cues = parseVtt(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0].speaker).toBe("Jonas");
    expect(cues[0].text).toBe("Lass uns über die Anforderungen sprechen.");
    expect(cues[0].startSec).toBeCloseTo(83.456, 2);
  });

  it("handles cues without identifiable speaker", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
Diese Zeile hat keinen Sprecher.
`;
    const cues = parseVtt(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0].speaker).toBe("");
    expect(cues[0].text).toBe("Diese Zeile hat keinen Sprecher.");
  });

  it("returns empty array for non-VTT input", () => {
    expect(parseVtt("not a vtt")).toEqual([]);
  });
});
```

- [ ] **Step 2: Test laufen lassen — muss FAIL ergeben**

Run: `npm test -- transcript-parser`
Expected: FAIL — `parseVtt` ist nicht definiert.

- [ ] **Step 3: Implementation**

```typescript
// features/knowledge/lib/ingestion/transcript-parser.ts

export interface TranscriptCue {
  speaker: string;     // "" wenn nicht identifizierbar
  startSec: number;
  endSec: number;
  text: string;
}

const TIMESTAMP_RE = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})\.(\d{3})/;
const VOICE_TAG_RE = /<v\s+([^>]+)>([\s\S]*?)<\/v>/i;
const SPEAKER_PREFIX_RE = /^([^:\n]{1,80}):\s*(.+)$/s;

function tsToSec(h: string, m: string, s: string, ms: string): number {
  return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;
}

export function parseVtt(input: string): TranscriptCue[] {
  if (!/^WEBVTT/m.test(input)) return [];
  const lines = input.replace(/\r\n/g, "\n").split("\n");
  const cues: TranscriptCue[] = [];

  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(TIMESTAMP_RE);
    if (!m) { i++; continue; }
    const startSec = tsToSec(m[1], m[2], m[3], m[4]);
    const endSec = tsToSec(m[5], m[6], m[7], m[8]);
    i++;
    const bodyLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== "") {
      bodyLines.push(lines[i]);
      i++;
    }
    const body = bodyLines.join("\n").trim();
    if (!body) { i++; continue; }

    let speaker = "";
    let text = body;

    const voice = body.match(VOICE_TAG_RE);
    if (voice) {
      speaker = voice[1].trim();
      text = voice[2].trim();
    } else {
      const sp = body.match(SPEAKER_PREFIX_RE);
      if (sp) {
        speaker = sp[1].trim();
        text = sp[2].trim();
      }
    }

    text = text.replace(/<\/?[^>]+>/g, "").trim();

    cues.push({ speaker, startSec, endSec, text });
    i++;
  }

  return cues;
}
```

- [ ] **Step 4: Test laufen — muss PASS ergeben**

Run: `npm test -- transcript-parser`
Expected: PASS (4 tests).

- [ ] **Step 5: Plain-Text-Adapter ergänzen (DOCX/MD/paste)**

Anhängen an `transcript-parser.ts`:

```typescript
import { parseDocxBuffer } from "./docx-parser";

export type ParsedTranscript =
  | { kind: "vtt"; cues: TranscriptCue[]; rawText: string }
  | { kind: "plain"; rawText: string };

export async function parseTranscriptInput(args: {
  source_type: "vtt" | "docx" | "md" | "paste";
  buffer?: Buffer;          // bei file-uploads
  text?: string;            // bei paste oder bereits geparseten Eingaben
}): Promise<ParsedTranscript> {
  if (args.source_type === "vtt") {
    const raw = args.text ?? args.buffer?.toString("utf8") ?? "";
    const cues = parseVtt(raw);
    return { kind: "vtt", cues, rawText: cuesToPlain(cues, raw) };
  }
  if (args.source_type === "docx") {
    if (!args.buffer) throw new Error("docx requires buffer");
    const text = await parseDocxBuffer(args.buffer);
    return { kind: "plain", rawText: text.trim() };
  }
  // md, paste: 1:1
  const raw = args.text ?? args.buffer?.toString("utf8") ?? "";
  return { kind: "plain", rawText: raw.trim() };
}

function cuesToPlain(cues: TranscriptCue[], fallback: string): string {
  if (cues.length === 0) return fallback;
  return cues
    .map((c) => (c.speaker ? `${c.speaker}: ${c.text}` : c.text))
    .join("\n");
}
```

Hinweis: `parseDocxBuffer` muss aus dem existierenden `features/knowledge/lib/ingestion/docx-parser.ts` exportiert werden — ggf. dort hinzufügen falls nur `parseDocxFile(path)` existiert. Konkret: schauen, anpassen, importieren.

- [ ] **Step 6: Commit**

```bash
git add features/knowledge/lib/ingestion/transcript-parser.ts \
        features/knowledge/lib/ingestion/__tests__/transcript-parser.test.ts
git commit -m "feat(transcripts): VTT parser + format adapters"
```

---

## Task 6: Speaker-basiertes Chunking

**Files:**
- Create: `features/knowledge/lib/ingestion/transcript-chunker.ts`
- Create: `features/knowledge/lib/ingestion/__tests__/transcript-chunker.test.ts`

- [ ] **Step 1: Tests schreiben**

```typescript
// features/knowledge/lib/ingestion/__tests__/transcript-chunker.test.ts
import { describe, it, expect } from "vitest";
import { chunkBySpeaker, chunkPlainText } from "../transcript-chunker";
import type { TranscriptCue } from "../transcript-parser";

const cue = (speaker: string, startSec: number, endSec: number, text: string): TranscriptCue =>
  ({ speaker, startSec, endSec, text });

const repeat = (s: string, n: number) => Array(n).fill(s).join(" ");

describe("chunkBySpeaker", () => {
  it("emits a chunk per speaker switch when buffer is large enough", () => {
    const cues: TranscriptCue[] = [
      cue("Anna", 0, 5, repeat("alpha", 60)),    // ~60 tokens
      cue("Anna", 5, 10, repeat("beta", 80)),    // ~80 tokens (140 total → over 200 threshold)
      cue("Bert", 10, 15, repeat("gamma", 50)),
      cue("Bert", 15, 20, repeat("delta", 60)),
    ];
    const chunks = chunkBySpeaker(cues, { minTokens: 200, maxTokens: 600 });
    expect(chunks).toHaveLength(2);
    expect(chunks[0].speakers).toEqual(["Anna"]);
    expect(chunks[0].startSec).toBe(0);
    expect(chunks[0].endSec).toBe(10);
    expect(chunks[1].speakers).toEqual(["Bert"]);
  });

  it("hard-caps at maxTokens even within same speaker", () => {
    const cues: TranscriptCue[] = [
      cue("Anna", 0, 100, repeat("word", 700)),
    ];
    const chunks = chunkBySpeaker(cues, { minTokens: 200, maxTokens: 600 });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    chunks.forEach((c) => expect(c.tokenCount).toBeLessThanOrEqual(600));
  });

  it("merges short consecutive speakers below minTokens", () => {
    const cues: TranscriptCue[] = [
      cue("Anna", 0, 1, "kurz"),
      cue("Bert", 1, 2, "auch kurz"),
      cue("Anna", 2, 10, repeat("longer", 220)),
    ];
    const chunks = chunkBySpeaker(cues, { minTokens: 200, maxTokens: 600 });
    expect(chunks).toHaveLength(1);
    expect(new Set(chunks[0].speakers)).toEqual(new Set(["Anna", "Bert"]));
  });
});

describe("chunkPlainText", () => {
  it("emits fixed-size chunks with overlap", () => {
    const text = repeat("hello", 1500); // ~1500 tokens
    const chunks = chunkPlainText(text, { chunkTokens: 500, overlapTokens: 50 });
    expect(chunks.length).toBeGreaterThan(2);
    chunks.forEach((c) => expect(c.tokenCount).toBeLessThanOrEqual(500 + 50));
  });

  it("returns one chunk for short input", () => {
    const text = "ein kurzer Satz.";
    const chunks = chunkPlainText(text, { chunkTokens: 500, overlapTokens: 50 });
    expect(chunks).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Test laufen — FAIL**

Run: `npm test -- transcript-chunker`
Expected: FAIL.

- [ ] **Step 3: Implementation**

```typescript
// features/knowledge/lib/ingestion/transcript-chunker.ts
import type { TranscriptCue } from "./transcript-parser";

export interface SpeakerChunk {
  content: string;
  speakers: string[];
  startSec: number;
  endSec: number;
  tokenCount: number;
}

export interface PlainChunk {
  content: string;
  tokenCount: number;
}

// Heuristic: ~1 token per ~4 chars. Good enough for budgeting; final cost
// uses Azure OpenAI tokenizer when actually embedding.
export function approxTokens(s: string): number {
  return Math.ceil(s.length / 4);
}

export function chunkBySpeaker(
  cues: TranscriptCue[],
  opts: { minTokens: number; maxTokens: number },
): SpeakerChunk[] {
  const out: SpeakerChunk[] = [];
  let buf: TranscriptCue[] = [];

  const bufTokens = () => buf.reduce((s, c) => s + approxTokens(c.text), 0);

  const emit = () => {
    if (buf.length === 0) return;
    const speakers = Array.from(new Set(buf.map((c) => c.speaker).filter(Boolean)));
    out.push({
      content: buf.map((c) => (c.speaker ? `${c.speaker}: ${c.text}` : c.text)).join("\n"),
      speakers,
      startSec: buf[0].startSec,
      endSec: buf[buf.length - 1].endSec,
      tokenCount: bufTokens(),
    });
    buf = [];
  };

  for (const c of cues) {
    const sameSpeaker = buf.length === 0 || buf[buf.length - 1].speaker === c.speaker;

    if (sameSpeaker) {
      buf.push(c);
      if (bufTokens() > opts.maxTokens) emit();
    } else {
      if (bufTokens() >= opts.minTokens) {
        emit();
        buf.push(c);
      } else {
        buf.push(c);
        if (bufTokens() > opts.maxTokens) emit();
      }
    }
  }
  emit();
  return out;
}

export function chunkPlainText(
  text: string,
  opts: { chunkTokens: number; overlapTokens: number },
): PlainChunk[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  // Approx 4 chars/token → ~0.75 words/token (English/German rough average)
  const wordsPerChunk = Math.max(1, Math.floor(opts.chunkTokens * 0.75));
  const wordsOverlap = Math.max(0, Math.floor(opts.overlapTokens * 0.75));

  const out: PlainChunk[] = [];
  let i = 0;
  while (i < words.length) {
    const end = Math.min(i + wordsPerChunk, words.length);
    const slice = words.slice(i, end).join(" ");
    out.push({ content: slice, tokenCount: approxTokens(slice) });
    if (end === words.length) break;
    i = end - wordsOverlap;
  }
  return out;
}
```

- [ ] **Step 4: Test laufen — PASS**

Run: `npm test -- transcript-chunker`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add features/knowledge/lib/ingestion/transcript-chunker.ts \
        features/knowledge/lib/ingestion/__tests__/transcript-chunker.test.ts
git commit -m "feat(transcripts): speaker-based + plain-text chunking"
```

---

## Task 7: Transcript-Access Helper

**Files:**
- Create: `shared/lib/auth/transcript-access.ts`
- Create: `shared/lib/auth/__tests__/transcript-access.test.ts`

Anmerkung: Tests prüfen die *Pure-Function-Logik* `canAccessTranscript()` mit injizierten Werten — nicht die DB-Variante mit echtem Customer-Lookup.

- [ ] **Step 1: Test schreiben**

```typescript
// shared/lib/auth/__tests__/transcript-access.test.ts
import { describe, it, expect } from "vitest";
import { canReadTranscript, canWriteTranscript } from "../transcript-access";
import type { CustomerAccessContext } from "../customer-access";

const ctx = (over: Partial<CustomerAccessContext> = {}): CustomerAccessContext => ({
  userId: 1,
  email: "user@example.com",
  isAdmin: false,
  allowed: ["acme"],
  ...over,
});

describe("canReadTranscript", () => {
  it("admin always reads", () => {
    expect(canReadTranscript(ctx({ isAdmin: true }), { customer_slug: "secret", uploaded_by: "x" })).toBe(true);
  });
  it("kunden-loses Transcript: jeder mit Knowledge-Tile (passed-in ctx implies tile)", () => {
    expect(canReadTranscript(ctx(), { customer_slug: null, uploaded_by: "stranger" })).toBe(true);
  });
  it("customer-bound: ja wenn slug allowed", () => {
    expect(canReadTranscript(ctx({ allowed: ["acme"] }), { customer_slug: "acme", uploaded_by: "x" })).toBe(true);
  });
  it("customer-bound: nein wenn slug nicht allowed", () => {
    expect(canReadTranscript(ctx({ allowed: ["other"] }), { customer_slug: "acme", uploaded_by: "x" })).toBe(false);
  });
  it("allowed=*: alles ok", () => {
    expect(canReadTranscript(ctx({ allowed: "*" }), { customer_slug: "anything", uploaded_by: "x" })).toBe(true);
  });
});

describe("canWriteTranscript", () => {
  it("admin always writes", () => {
    expect(canWriteTranscript(ctx({ isAdmin: true, email: "admin@x" }), { customer_slug: null, uploaded_by: "other" })).toBe(true);
  });
  it("uploader writes own transcript", () => {
    expect(canWriteTranscript(ctx({ email: "me@x" }), { customer_slug: null, uploaded_by: "me@x" })).toBe(true);
  });
  it("non-uploader, non-admin cannot write", () => {
    expect(canWriteTranscript(ctx({ email: "me@x", isAdmin: false }), { customer_slug: "acme", uploaded_by: "other@x" })).toBe(false);
  });
});
```

- [ ] **Step 2: Test laufen — FAIL**

Run: `npm test -- transcript-access`
Expected: FAIL.

- [ ] **Step 3: Implementation**

```typescript
// shared/lib/auth/transcript-access.ts
import { NextResponse } from "next/server";
import { loadCustomerAccess, canAccessCustomer, type CustomerAccessContext } from "./customer-access";
import { getTranscriptById, type MeetingTranscript } from "@/shared/lib/db/transcripts-client";

export interface TranscriptCheckTarget {
  customer_slug: string | null;
  uploaded_by: string;
}

export function canReadTranscript(ctx: CustomerAccessContext, t: TranscriptCheckTarget): boolean {
  if (ctx.isAdmin) return true;
  if (t.customer_slug === null) return true; // kunden-loses Transcript: alle mit Knowledge-Tile
  return canAccessCustomer(ctx, t.customer_slug);
}

export function canWriteTranscript(ctx: CustomerAccessContext, t: TranscriptCheckTarget): boolean {
  if (ctx.isAdmin) return true;
  return ctx.email === t.uploaded_by;
}

export async function requireTranscriptAccess(
  id: string,
  mode: "read" | "write",
): Promise<
  | { ok: true; ctx: CustomerAccessContext; transcript: MeetingTranscript }
  | { ok: false; response: NextResponse }
> {
  const loaded = await loadCustomerAccess();
  if (!loaded.ok) return loaded;

  const transcript = await getTranscriptById(id);
  if (!transcript) {
    return { ok: false, response: NextResponse.json({ error: "not found" }, { status: 404 }) };
  }

  const allowed =
    mode === "read"
      ? canReadTranscript(loaded.ctx, transcript)
      : canWriteTranscript(loaded.ctx, transcript);
  if (!allowed) {
    return { ok: false, response: NextResponse.json({ error: "Access denied" }, { status: 403 }) };
  }

  return { ok: true, ctx: loaded.ctx, transcript };
}
```

- [ ] **Step 4: Test laufen — PASS**

Run: `npm test -- transcript-access`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add shared/lib/auth/transcript-access.ts \
        shared/lib/auth/__tests__/transcript-access.test.ts
git commit -m "feat(transcripts): auth helper canRead/canWrite + requireTranscriptAccess"
```

---

## Task 8: Index-Schema + Provisioning für `meeting-transcripts-shared`

**Files:**
- Create: `shared/lib/azure/transcript-index-schema.ts`
- Modify: `shared/lib/azure/index-manager.ts` (neue Methode `ensureMeetingTranscriptsSharedIndex`)

- [ ] **Step 1: Schema-Datei**

```typescript
// shared/lib/azure/transcript-index-schema.ts
import { SearchIndex } from "@azure/search-documents";

export const MEETING_TRANSCRIPTS_SHARED_INDEX = "meeting-transcripts-shared";

// Felder die zusätzlich zum bestehenden chunk-schema von Transcripten gebraucht werden.
// Werden auch in Customer-Indizes als optional ergänzt.
export const TRANSCRIPT_EXTRA_FIELDS = [
  { name: "transcript_id",  type: "Edm.String",         filterable: true,  searchable: false },
  { name: "customer_slug",  type: "Edm.String",         filterable: true,  searchable: false },
  { name: "occurred_at",    type: "Edm.DateTimeOffset", filterable: true,  sortable: true },
  { name: "uploaded_by",    type: "Edm.String",         filterable: true,  searchable: false },
] as const;

export function buildTranscriptSharedIndex(): Pick<SearchIndex, "name" | "fields" | "vectorSearch"> {
  return {
    name: MEETING_TRANSCRIPTS_SHARED_INDEX,
    fields: [
      { name: "id", type: "Edm.String", key: true, filterable: true },
      { name: "content", type: "Edm.String", searchable: true, analyzerName: "de.microsoft" },
      { name: "content_vector", type: "Collection(Edm.Single)", searchable: true,
        vectorSearchDimensions: 3072, vectorSearchProfileName: "default-profile" },
      { name: "metadata_source", type: "Edm.String", filterable: true, searchable: true },
      { name: "metadata_object", type: "Edm.String", filterable: true, searchable: true },
      { name: "metadata_type",   type: "Edm.String", filterable: true },
      { name: "metadata_line_start", type: "Edm.Int32", filterable: true },
      { name: "metadata_line_end",   type: "Edm.Int32", filterable: true },
      ...TRANSCRIPT_EXTRA_FIELDS.map((f) => ({ ...f })),
    ],
    vectorSearch: {
      algorithms: [{ name: "default-hnsw", kind: "hnsw" }],
      profiles: [{ name: "default-profile", algorithmConfigurationName: "default-hnsw" }],
    },
  } as any;
}
```

- [ ] **Step 2: index-manager erweitern**

Anhang an `shared/lib/azure/index-manager.ts` (in der `IndexManager`-Klasse):

```typescript
import { buildTranscriptSharedIndex, MEETING_TRANSCRIPTS_SHARED_INDEX, TRANSCRIPT_EXTRA_FIELDS } from "./transcript-index-schema";

  public async ensureMeetingTranscriptsSharedIndex(): Promise<void> {
    try {
      await this.indexClient.getIndex(MEETING_TRANSCRIPTS_SHARED_INDEX);
      return; // existiert bereits
    } catch (e: any) {
      if (e?.statusCode !== 404) throw e;
    }
    const def = buildTranscriptSharedIndex();
    await this.indexClient.createIndex(def as any);
    console.log(`[index-manager] Created index ${MEETING_TRANSCRIPTS_SHARED_INDEX}`);
  }

  /**
   * Stellt sicher dass ein Customer-Index die zusätzlichen Transcript-Felder
   * (transcript_id, customer_slug, occurred_at, uploaded_by) als optionale
   * Felder hat. Idempotent — wenn alle vorhanden, no-op.
   */
  public async ensureTranscriptFieldsOnCustomerIndex(indexName: string): Promise<void> {
    try {
      const existing = await this.indexClient.getIndex(indexName);
      const fieldNames = new Set((existing.fields as any[]).map((f) => f.name));
      const missing = TRANSCRIPT_EXTRA_FIELDS.filter((f) => !fieldNames.has(f.name));
      if (missing.length === 0) return;
      const updated = {
        ...existing,
        fields: [...(existing.fields as any[]), ...missing.map((f) => ({ ...f }))],
      };
      await this.indexClient.createOrUpdateIndex(updated);
      console.log(`[index-manager] Augmented ${indexName} with ${missing.length} transcript fields`);
    } catch (e: any) {
      if (e?.statusCode === 404) {
        console.warn(`[index-manager] Cannot augment missing index ${indexName}`);
        return;
      }
      throw e;
    }
  }
```

- [ ] **Step 3: Commit**

```bash
git add shared/lib/azure/transcript-index-schema.ts shared/lib/azure/index-manager.ts
git commit -m "feat(transcripts): shared index schema + customer-index augmentation"
```

---

## Task 9: Ingest-Pipeline

**Files:**
- Create: `shared/lib/ingestion/transcript-ingest.ts`

- [ ] **Step 1: Pipeline schreiben**

```typescript
// shared/lib/ingestion/transcript-ingest.ts
import {
  getTranscriptById, setIndexStatus, setSummary,
  type MeetingTranscript,
} from "@/shared/lib/db/transcripts-client";
import { parseTranscriptInput } from "@/features/knowledge/lib/ingestion/transcript-parser";
import { chunkBySpeaker, chunkPlainText } from "@/features/knowledge/lib/ingestion/transcript-chunker";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { SearchClient, AzureKeyCredential } from "@azure/search-documents";
import { AzureOpenAI } from "openai";
import { generateCompletion } from "@/shared/lib/ai/ai-service";

const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
const EMBEDDING_API_VERSION = process.env.AZURE_OPENAI_EMBEDDING_API_VERSION || "2024-02-15-preview";
const EMBED_BATCH = 16;

interface PreparedChunk {
  id: string;
  content: string;
  metadata_source: string;
  metadata_object: string;
  metadata_type: "transcript_chunk" | "transcript_summary";
  metadata_line_start: number | null;
  metadata_line_end: number | null;
  transcript_id: string;
  customer_slug: string | null;
  occurred_at: string | null;
  uploaded_by: string;
}

function getOpenAI(): AzureOpenAI {
  const tempBaseUrl = process.env.OPENAI_BASE_URL;
  delete process.env.OPENAI_BASE_URL;
  const c = new AzureOpenAI({
    apiKey: process.env.AZURE_OPENAI_API_KEY!,
    endpoint: process.env.AZURE_OPENAI_ENDPOINT!,
    apiVersion: EMBEDDING_API_VERSION,
  });
  if (tempBaseUrl) process.env.OPENAI_BASE_URL = tempBaseUrl;
  return c;
}

async function embedAll(texts: string[]): Promise<number[][]> {
  const client = getOpenAI();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const r = await client.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: batch });
    for (const item of r.data) out.push(item.embedding);
  }
  return out;
}

function indexClient(indexName: string): SearchClient<unknown> {
  return new SearchClient(
    process.env.AZURE_SEARCH_ENDPOINT!,
    indexName,
    new AzureKeyCredential(process.env.AZURE_SEARCH_KEY!),
  );
}

async function pushChunks(indexName: string, chunks: PreparedChunk[], vectors: number[][]): Promise<void> {
  const docs = chunks.map((c, i) => ({ ...c, content_vector: vectors[i] }));
  const sc = indexClient(indexName);
  await sc.uploadDocuments(docs);
}

async function deleteAllChunksForTranscript(indexName: string, transcriptId: string): Promise<void> {
  const sc = indexClient(indexName);
  // Alle docs mit transcript_id holen, dann löschen
  const ids: { id: string }[] = [];
  const r = await sc.search("*", { filter: `transcript_id eq '${transcriptId}'`, select: ["id"], top: 1000 } as any);
  for await (const hit of r.results) ids.push({ id: (hit.document as any).id });
  if (ids.length > 0) await sc.deleteDocuments(ids as any);
}

const SUMMARY_PROMPT = `Du bist ein Meeting-Zusammenfasser. Fasse das folgende Meeting-Transkript in 3-6 Sätzen zusammen. Nenne Hauptthemen, Entscheidungen und Action Items. Antworte ausschließlich auf Deutsch, in Fließtext, ohne Aufzählung.`;

async function generateSummary(rawText: string): Promise<string> {
  const truncated = rawText.length > 60000 ? rawText.slice(0, 60000) : rawText;
  return generateCompletion(
    "azure-openai-mini", // Foundry-Default — hier ggf. anpassen wenn ai-service.ts anderen Key nutzt
    [{ role: "user", content: truncated }],
    SUMMARY_PROMPT,
  );
}

export async function ingestTranscript(transcriptId: string): Promise<void> {
  const t = await getTranscriptById(transcriptId);
  if (!t) throw new Error(`Transcript ${transcriptId} not found`);

  await setIndexStatus(transcriptId, "indexing", { error: null });

  try {
    // Index sicherstellen
    if (t.customer_slug === null) {
      await indexManager.ensureMeetingTranscriptsSharedIndex();
    } else {
      await indexManager.ensureTranscriptFieldsOnCustomerIndex(t.index_name);
    }

    // Parsen + chunken
    const parsed = await parseTranscriptInput({
      source_type: t.source_type,
      text: t.raw_text,
    });

    const chunks: PreparedChunk[] = [];

    if (parsed.kind === "vtt") {
      const speakerChunks = chunkBySpeaker(parsed.cues, { minTokens: 200, maxTokens: 600 });
      speakerChunks.forEach((c, i) => chunks.push({
        id: `${transcriptId}__c${i}`,
        content: c.content,
        metadata_source: t.title,
        metadata_object: c.speakers.join(", "),
        metadata_type: "transcript_chunk",
        metadata_line_start: Math.round(c.startSec),
        metadata_line_end: Math.round(c.endSec),
        transcript_id: transcriptId,
        customer_slug: t.customer_slug,
        occurred_at: t.occurred_at,
        uploaded_by: t.uploaded_by,
      }));
    } else {
      const plainChunks = chunkPlainText(parsed.rawText, { chunkTokens: 500, overlapTokens: 50 });
      plainChunks.forEach((c, i) => chunks.push({
        id: `${transcriptId}__c${i}`,
        content: c.content,
        metadata_source: t.title,
        metadata_object: "",
        metadata_type: "transcript_chunk",
        metadata_line_start: null,
        metadata_line_end: null,
        transcript_id: transcriptId,
        customer_slug: t.customer_slug,
        occurred_at: t.occurred_at,
        uploaded_by: t.uploaded_by,
      }));
    }

    if (chunks.length === 0) throw new Error("No chunks produced from transcript");

    // Embeddings (Chunks)
    const chunkVecs = await embedAll(chunks.map((c) => c.content));
    await pushChunks(t.index_name, chunks, chunkVecs);

    // Auto-Summary
    const summary = await generateSummary(parsed.rawText);
    const summaryChunk: PreparedChunk = {
      id: `${transcriptId}__summary`,
      content: summary,
      metadata_source: t.title,
      metadata_object: "summary",
      metadata_type: "transcript_summary",
      metadata_line_start: null,
      metadata_line_end: null,
      transcript_id: transcriptId,
      customer_slug: t.customer_slug,
      occurred_at: t.occurred_at,
      uploaded_by: t.uploaded_by,
    };
    const [summaryVec] = await embedAll([summary]);
    await pushChunks(t.index_name, [summaryChunk], [summaryVec]);
    await setSummary(transcriptId, summary);

    await setIndexStatus(transcriptId, "ready", {
      chunkCount: chunks.length + 1,
      indexedAt: new Date().toISOString(),
      error: null,
    });
  } catch (err: any) {
    await setIndexStatus(transcriptId, "failed", {
      error: String(err?.stack ?? err?.message ?? err),
    });
    throw err;
  }
}

export async function reindexTranscript(transcriptId: string, oldIndexName?: string): Promise<void> {
  const t = await getTranscriptById(transcriptId);
  if (!t) throw new Error(`Transcript ${transcriptId} not found`);

  // Alte Chunks aus altem ODER aktuellem Index löschen
  await deleteAllChunksForTranscript(oldIndexName ?? t.index_name, transcriptId);
  if (oldIndexName && oldIndexName !== t.index_name) {
    await deleteAllChunksForTranscript(t.index_name, transcriptId); // safety
  }

  await ingestTranscript(transcriptId);
}
```

**Hinweis zum Modell-Key in `generateSummary`:** Vor Implementierung kurz checken, welcher Key in `shared/lib/ai/ai-service.ts` für Foundry-GPT-5.4-mini steht. Memory `project_devops-from-document` sagt GPT-5.4 wurde dort als Default eingeführt — gleicher Key übernehmen. Wenn unklar: Datei lesen, Konstante nutzen, hier den richtigen Wert eintragen.

- [ ] **Step 2: Commit**

```bash
git add shared/lib/ingestion/transcript-ingest.ts
git commit -m "feat(transcripts): end-to-end ingest pipeline (parse, chunk, embed, push, summary)"
```

---

## Task 10: API — `GET /api/knowledge-base/transcripts` (List)

**Files:**
- Create: `app/api/knowledge-base/transcripts/route.ts`

- [ ] **Step 1: GET-Handler schreiben**

```typescript
// app/api/knowledge-base/transcripts/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { loadCustomerAccess } from "@/shared/lib/auth/customer-access";
import { listTranscripts, insertTranscript } from "@/shared/lib/db/transcripts-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { ingestTranscript } from "@/shared/lib/ingestion/transcript-ingest";
import { MEETING_TRANSCRIPTS_SHARED_INDEX } from "@/shared/lib/azure/transcript-index-schema";

export async function GET(req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const access = await loadCustomerAccess();
  if (!access.ok) return access.response;

  const url = new URL(req.url);
  const customerParam = url.searchParams.get("customer");
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  const q = url.searchParams.get("q") ?? undefined;
  const limit = Number(url.searchParams.get("limit") ?? 100);
  const offset = Number(url.searchParams.get("offset") ?? 0);

  // Permission-Filter:
  // Admin oder allowed='*' → alles. Sonst: kunden-lose IMMER, plus eigene allowed slugs.
  const isWildcardAccess = access.ctx.isAdmin || access.ctx.allowed === "*";
  const slugsFilter = isWildcardAccess
    ? undefined
    : (access.ctx.allowed as string[]);

  let customer_slug: string | null | undefined = undefined;
  if (customerParam !== null && customerParam !== "") {
    customer_slug = customerParam === "__none__" ? null : customerParam;
  }

  const transcripts = await listTranscripts({
    customer_slug,
    customer_slugs_in: customer_slug !== undefined ? undefined : slugsFilter,
    include_orphan: customer_slug !== undefined ? undefined : true,
    from, to, q, limit, offset,
  });

  return NextResponse.json({ transcripts });
}

export async function POST(req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const access = await loadCustomerAccess();
  if (!access.ok) return access.response;

  let title: string;
  let customer_slug: string | null;
  let occurred_at: string | null;
  let source_type: "vtt" | "docx" | "md" | "paste";
  let original_filename: string | null;
  let raw_text: string;

  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const fd = await req.formData();
    title = String(fd.get("title") ?? "");
    const cs = fd.get("customer_slug");
    customer_slug = cs === null || cs === "" ? null : String(cs);
    const occ = fd.get("occurred_at");
    occurred_at = occ === null || occ === "" ? null : String(occ);
    source_type = String(fd.get("source_type") ?? "paste") as any;
    const file = fd.get("file") as File | null;
    if (file) {
      original_filename = file.name;
      raw_text = await file.text();
    } else {
      original_filename = null;
      raw_text = String(fd.get("raw_text") ?? "");
    }
  } else {
    const body = await req.json();
    title = body.title;
    customer_slug = body.customer_slug ?? null;
    occurred_at = body.occurred_at ?? null;
    source_type = body.source_type;
    original_filename = body.original_filename ?? null;
    raw_text = body.raw_text;
  }

  if (!title || !raw_text || !source_type) {
    return NextResponse.json({ error: "title, raw_text, source_type required" }, { status: 400 });
  }
  if (!["vtt","docx","md","paste"].includes(source_type)) {
    return NextResponse.json({ error: "invalid source_type" }, { status: 400 });
  }

  // Permission: customer_slug muss accessible sein
  let index_name: string;
  if (customer_slug === null) {
    index_name = MEETING_TRANSCRIPTS_SHARED_INDEX;
  } else {
    const customer = await getCustomerBySlug(customer_slug);
    if (!customer) {
      return NextResponse.json({ error: `customer '${customer_slug}' not found` }, { status: 404 });
    }
    const allowed = access.ctx.isAdmin || access.ctx.allowed === "*" || (access.ctx.allowed as string[]).includes(customer_slug);
    if (!allowed) {
      return NextResponse.json({ error: `Access denied to '${customer_slug}'` }, { status: 403 });
    }
    index_name = customer.primary_index;
  }

  const { id } = await insertTranscript({
    title,
    customer_slug,
    index_name,
    occurred_at,
    source_type,
    original_filename,
    raw_text,
    uploaded_by: access.ctx.email,
  });

  // Fire-and-forget Ingest. Errors landen via setIndexStatus in der Tabelle.
  void ingestTranscript(id).catch((e) => console.error(`[transcripts POST] ingest failed for ${id}:`, e));

  return NextResponse.json({ id, status: "pending" }, { status: 202 });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/knowledge-base/transcripts/route.ts
git commit -m "feat(transcripts): API GET (list) + POST (create + kick ingest)"
```

---

## Task 11: API — Detail / Patch / Delete

**Files:**
- Create: `app/api/knowledge-base/transcripts/[id]/route.ts`

- [ ] **Step 1: Handler schreiben**

```typescript
// app/api/knowledge-base/transcripts/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireTranscriptAccess } from "@/shared/lib/auth/transcript-access";
import { patchTranscript, deleteTranscript } from "@/shared/lib/db/transcripts-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { reindexTranscript } from "@/shared/lib/ingestion/transcript-ingest";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { MEETING_TRANSCRIPTS_SHARED_INDEX } from "@/shared/lib/azure/transcript-index-schema";

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "read");
  if (!access.ok) return access.response;
  return NextResponse.json({ transcript: access.transcript });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "write");
  if (!access.ok) return access.response;

  const body = await req.json();
  const oldIndex = access.transcript.index_name;
  const oldCustomerSlug = access.transcript.customer_slug;

  // customer_slug change → neuen index_name resolven; ggf. anderer Customer-Index oder Shared-Index
  let nextIndexName: string | undefined = undefined;
  if (body.customer_slug !== undefined && body.customer_slug !== oldCustomerSlug) {
    if (body.customer_slug === null) {
      nextIndexName = MEETING_TRANSCRIPTS_SHARED_INDEX;
    } else {
      const c = await getCustomerBySlug(body.customer_slug);
      if (!c) return NextResponse.json({ error: "customer not found" }, { status: 404 });
      const allowed = access.ctx.isAdmin || access.ctx.allowed === "*" || (access.ctx.allowed as string[]).includes(body.customer_slug);
      if (!allowed) return NextResponse.json({ error: "Access denied to new customer" }, { status: 403 });
      nextIndexName = c.primary_index;
    }
  }

  await patchTranscript(id, {
    title: body.title,
    customer_slug: body.customer_slug,
    index_name: nextIndexName,
    occurred_at: body.occurred_at,
    raw_text: body.raw_text,
  });

  // Re-Index triggern wenn raw_text oder customer_slug/index_name geändert
  if (body.raw_text !== undefined || nextIndexName !== undefined) {
    void reindexTranscript(id, nextIndexName ? oldIndex : undefined).catch((e) =>
      console.error(`[transcripts PATCH] reindex failed for ${id}:`, e),
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "write");
  if (!access.ok) return access.response;

  // Chunks aus Index killen
  try {
    const sc = indexManager["getClient"](access.transcript.index_name); // existierende private; wenn nicht zugaenglich: über federatedSearch + delete
    const ids: { id: string }[] = [];
    const r = await sc.search("*", { filter: `transcript_id eq '${id}'`, select: ["id"], top: 1000 } as any);
    for await (const hit of r.results) ids.push({ id: (hit.document as any).id });
    if (ids.length > 0) await sc.deleteDocuments(ids as any);
  } catch (e) {
    console.warn(`[transcripts DELETE] index cleanup non-fatal for ${id}:`, e);
  }

  await deleteTranscript(id);
  return NextResponse.json({ ok: true });
}
```

Anmerkung: `indexManager["getClient"]` — wenn die Methode `getClient` private ist, statt dessen einen public-Wrapper `indexManager.getSearchClient(indexName)` in `index-manager.ts` ergänzen. Vor Implementation kurz prüfen.

- [ ] **Step 2: Commit**

```bash
git add app/api/knowledge-base/transcripts/[id]/route.ts
git commit -m "feat(transcripts): API GET/PATCH/DELETE detail endpoint"
```

---

## Task 12: API — Reindex

**Files:**
- Create: `app/api/knowledge-base/transcripts/[id]/reindex/route.ts`

- [ ] **Step 1: Handler**

```typescript
// app/api/knowledge-base/transcripts/[id]/reindex/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireTranscriptAccess } from "@/shared/lib/auth/transcript-access";
import { reindexTranscript } from "@/shared/lib/ingestion/transcript-ingest";

interface Params { params: Promise<{ id: string }> }

export async function POST(_req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "write");
  if (!access.ok) return access.response;

  void reindexTranscript(id).catch((e) =>
    console.error(`[transcripts reindex] failed for ${id}:`, e),
  );
  return NextResponse.json({ status: "indexing" }, { status: 202 });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/knowledge-base/transcripts/[id]/reindex/route.ts
git commit -m "feat(transcripts): API reindex endpoint"
```

---

## Task 13: Migration registrieren + Smoke-Test

**Files:**
- Modify: `shared/lib/db/run-all-migrations.ts` (falls existiert) — Migration `035` einreihen
- Smoke-Test: manueller VTT-Upload via `curl` gegen lokalen Dev-Server

- [ ] **Step 1: Migration-Runner anpassen**

```bash
# Erst checken ob run-all-migrations.ts existiert
ls shared/lib/db/run-all-migrations.ts || ls scripts/run-all-migrations.* 2>&1
```

Falls vorhanden: dort die neue Migration in der nummerierten Liste eintragen (analog zu existierenden Einträgen). Falls nicht: nichts zu tun, Migration wird über `/api/migrate` Endpoint nach Deploy einzeln gefahren (per Memory `reference_migrate_endpoint`).

- [ ] **Step 2: Lokal Dev-Server starten**

```bash
npm install
npm run dev
```

Erwartet: Server lauscht auf `http://localhost:3000`. `.env.local` muss alle nötigen Env-Vars haben (siehe `.env.local.example`).

- [ ] **Step 3: Migration gegen Lokale-DB-Connection (= prod laut Memory) fahren**

Optionen:
- Direkt SQL via Azure Data Studio
- ODER nach dem ersten Deploy: `gh workflow run deploy.yml -f environment=staging` → dann `POST /api/migrate` (siehe `reference_migrate_endpoint`)

Vorerst: Lokal manuell.

- [ ] **Step 4: Test-VTT erzeugen**

```bash
cat > /tmp/test-meeting.vtt <<'EOF'
WEBVTT

00:00:01.000 --> 00:00:08.000
<v Jonas Merfeld>Wir starten heute mit der Diskussion zu Anforderung A: Posting-Setup automatisieren.</v>

00:00:08.500 --> 00:00:18.000
<v Anna Becker>Aus Sicht der Buchhaltung muss das Audit-Log alle Postings enthalten — sonst akzeptieren wir es nicht.</v>

00:00:18.500 --> 00:00:30.000
<v Jonas Merfeld>Ok, wir nehmen das als Must-Have auf. Action Item: Anna prüft mit Compliance bis Freitag.</v>
EOF
```

- [ ] **Step 5: Upload via curl + Status-Polling**

```bash
# Login-Cookie holen (Test-Account, siehe CLAUDE.md)
COOKIE_FILE=/tmp/nexus-cookies.txt
curl -c $COOKIE_FILE -L -X POST "http://localhost:3000/api/auth/callback/credentials" \
  -d "username=test@rsm-nexus.dev&password=NexusTest2026!&csrfToken=…"
# (csrfToken aus /api/auth/csrf holen — oder SKIP_AUTH=true setzen für lokal)

# Upload
RESP=$(curl -b $COOKIE_FILE -s -X POST "http://localhost:3000/api/knowledge-base/transcripts" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Smoketest Kickoff",
    "customer_slug": null,
    "occurred_at": "2026-04-27T10:00:00Z",
    "source_type": "vtt",
    "raw_text": "WEBVTT\n\n00:00:01.000 --> 00:00:08.000\n<v Jonas>Test cue eins.</v>\n\n00:00:09.000 --> 00:00:18.000\n<v Anna>Test cue zwei mit etwas mehr Text damit der Chunk groesser wird.</v>"
  }')
echo $RESP
ID=$(echo $RESP | jq -r .id)

# Polling
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 2
  STATUS=$(curl -b $COOKIE_FILE -s "http://localhost:3000/api/knowledge-base/transcripts/$ID" | jq -r .transcript.index_status)
  echo "iter $i status=$STATUS"
  if [ "$STATUS" = "ready" ] || [ "$STATUS" = "failed" ]; then break; fi
done
```

Erwartet: `index_status` wechselt von `pending` → `indexing` → `ready` mit `chunk_count >= 2` (1 chunk + 1 summary). Bei `failed`: `index_error` lesen, fixen, reindexen.

- [ ] **Step 6: Cleanup-Check (Delete)**

```bash
curl -b $COOKIE_FILE -X DELETE "http://localhost:3000/api/knowledge-base/transcripts/$ID"
# Detail-GET danach soll 404 ergeben:
curl -b $COOKIE_FILE -s -o /dev/null -w "%{http_code}" "http://localhost:3000/api/knowledge-base/transcripts/$ID"
# Erwartet: 404
```

- [ ] **Step 7: Commit (falls Migration-Runner geändert)**

```bash
git add shared/lib/db/run-all-migrations.ts 2>/dev/null && \
  git commit -m "chore(transcripts): register migration 035" || echo "no runner changes"
```

---

## Task 14: Push + PR

- [ ] **Step 1: Branch pushen**

```bash
git push -u origin feature/doc-rag-kundenhub
```

- [ ] **Step 2: PR erstellen**

```bash
gh pr create --title "feat(transcripts): M1 — Datenfundament + Ingest + CRUD-API" --body "$(cat <<'EOF'
## Summary
- Migration `035_meeting_transcripts.sql` (table `MeetingTranscripts`)
- VTT-Parser + Speaker-basiertes Chunking + Plain-Text-Adapter (DOCX/MD/paste)
- Ingest-Pipeline: parse → chunk → embed → push → auto-summary via Foundry
- CRUD-API unter `/api/knowledge-base/transcripts` mit Permission-Inheritance vom Customer-Hub
- Index-Schema-Helpers: `meeting-transcripts-shared` Provisioning + Customer-Index-Augmentation

## Spec
docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md

## Test plan
- [x] Unit: VTT-Parser, Chunker, transcript-access (vitest)
- [ ] Smoke: Upload VTT → polling zeigt `index_status='ready'` mit `chunk_count >= 2`
- [ ] Smoke: PATCH `customer_slug` triggert reindex (alte chunks weg, neue im neuen index)
- [ ] Smoke: DELETE killt Row + Chunks
- [ ] Permission: Non-Admin ohne customer:acme bekommt bei Detail-GET eines acme-Transcripts 403

## Out of scope
- UI (M2)
- Doc-Generator Wiring (M3)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Nach Merge — Migration auf Staging fahren**

Per Memory `reference_migrate_endpoint` und `feedback_migrate_autonomously`:

```bash
# Nach Merge in main:
gh workflow run deploy.yml -f environment=staging
# Sobald Deploy durch:
curl -X POST "https://rsm-nxs-stg-4q7.azurewebsites.net/api/migrate" \
  -H "X-Auth: $(grep AUTH_SECRET .env.local | cut -d= -f2)"
```

Per Memory `feedback_deploy_prod_directly` + `project_staging_db_exhausted`: wenn Staging-DB-Quota voll ist, direkt Prod-Deploy:

```bash
gh workflow run deploy.yml -f environment=production
curl -X POST "https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate" \
  -H "X-Auth: $(grep AUTH_SECRET .env.local | cut -d= -f2)"
```

---

## Self-Review Checklist (für den Plan-Author)

**Spec coverage:**
- [x] DB-Tabelle `MeetingTranscripts` → Task 1
- [x] CRUD-Funktionen → Tasks 2-4
- [x] VTT-Parser + Format-Adapter → Task 5
- [x] Speaker-basiertes Chunking + plain-text-Chunking → Task 6
- [x] Auth-Helper `requireTranscriptAccess` → Task 7
- [x] Index-Schema + Provisioning → Task 8
- [x] End-to-end Ingest-Pipeline (parse, chunk, embed, push, summary) → Task 9
- [x] API GET (list) + POST → Task 10
- [x] API GET (detail) + PATCH + DELETE → Task 11
- [x] API reindex → Task 12
- [x] Migration ausführen + Smoke-Test → Task 13
- [x] Push + PR + Deploy → Task 14

**Out-of-Scope der M1:**
- UI für Transcript-Verwaltung → M2
- Doc-Generator Wiring (Picker, RAG-Service, Re-Generate-UI) → M3
- Pro-Index Filter im federatedSearch → M3 (nicht in M1 nötig, weil M1-Smoke nur via Direkt-Search testet)

**Type consistency:**
- `MeetingTranscript`, `TranscriptInsert`, `TranscriptPatch`, `TranscriptListFilter` konsistent in allen Tasks.
- `requireTranscriptAccess` Rückgabe-Shape matched bestehendes `requireCustomerAccess` Pattern.

**Placeholder scan:**
- Keine TBD/TODO/Implement-Later Schnipsel.
- Alle Tests haben echtes Test-Code, alle Implementierungen haben echtes Implementation-Code.
- Hinweis bei Task 9 (`generateSummary` Modell-Key): konkrete Lookup-Anweisung statt Platzhalter — Ausnahme weil ai-service-Konstante per Repo-Lookup zu ermitteln ist, nicht aus dem Spec ableitbar.

**Open Risks (aus Spec übernommen):**
- Background-Ingest stirbt mit App-Service-Restart → in M1 nicht gelöst, aber `index_status='indexing' > 10min = failed` Recovery-Cron in einer separaten Folge-Initiative.
- Embedding-Rate-Limits bei großen Transcripten — bei Smoke-Test mit 2h-VTT ggf. nachjustieren.
