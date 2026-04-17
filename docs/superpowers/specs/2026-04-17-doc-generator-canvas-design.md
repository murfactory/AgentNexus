# Doc Generator — Canvas with Template-Based BRD/SVD Generation

**Date:** 2026-04-17
**Status:** Design (approved in brainstorming, pending final spec review)
**Feature:** `features/doc-generator/`
**Scope:** MVP — Phase 1

## Context

The existing `doc-generator` feature generates BRD and SVD documents as Markdown from Azure DevOps work items and free-text context. The current state has several gaps:

- HTML-encoded work-item descriptions are sent raw into AI prompts (token bloat, malformed markdown output).
- Work-item parent/child hierarchy is ignored despite being typed.
- The UI promises "Word template upload" but only accepts pasted text.
- No `.docx` or `.md` export — only clipboard copy.
- No persistence — refresh loses the generated document.
- No work-item filter, no BRD → SVD handoff, no reusable templates.

The new vision is a **chat-driven canvas**: user picks a system-anchored Word template (BRD or SVD), provides context (work items, uploaded files, free text), chats with AI to fill the template's placeholders, sees a live HTML preview of the filled document, and exports a pixel-perfect `.docx` (or PDF) at the end.

## Goals

1. **Pixel-perfect `.docx` export** that matches admin-maintained Word templates, including corporate design, tables, and styling.
2. **Admin-managed template library** — upload `.docx` files once, system auto-detects placeholders, templates available to all users.
3. **Chat-driven generation** — user interacts via chat; AI updates specific placeholders; live preview reflects state.
4. **Multiple context sources** — work items (with hierarchy + filters), file uploads (PDF, DOCX, VTT, TXT, MD), free text.
5. **Session persistence** — pick up where you left off.

## Non-Goals (MVP)

- In-canvas editing (Phase 2).
- Versioning UI with restore (Phase 2 — snapshots happen implicitly via chat-message history in MVP).
- Knowledge Base integration (Phase 2).
- Share links / comments (Phase 3).
- Realtime multi-user collaboration (not planned — async workflow does not warrant the infrastructure cost).

## Architecture

### High-level

```
┌─ Sidebar (Kontext) ─┬─ Chat ────────────┬─ Preview ─────────┐
│ [Work Items]        │ User ↔ AI         │  mammoth-rendered │
│ [Dateien]           │ streaming         │  HTML of current  │
│ [KB] (disabled)     │                   │  placeholder fill │
│ [Freitext]          │                   │  state            │
│                     │                   │                   │
│ Token counter       │                   │ [📥 .docx][📄 PDF]│
└─────────────────────┴───────────────────┴───────────────────┘
```

### Components

- **Template Store** — `.docx` files in Azure Blob Storage + metadata (placeholder definitions) in SQL.
- **Session Store** — one row per in-progress document; holds selected template, current placeholder values, context configuration, chat history.
- **AI Orchestrator** — receives a user chat message; builds a prompt from system template + cached context + chat history; responds via a single `update_placeholders` tool call (structured output, not free text).
- **Renderer** — two-tier:
  - **Live preview:** `mammoth` renders current placeholder fill state to HTML (~500 ms, ~90 % fidelity).
  - **Export:** `docxtemplater` merges placeholder values into original `.docx` template (pixel-perfect).
- **Exporter** — `.docx` via `docxtemplater`; PDF via LibreOffice / Gotenberg (server-side).

### Preview technology decision

Three options were evaluated:

| Variant | Fidelity | Speed | Complexity |
|---|---|---|---|
| Markdown → HTML | ~80 % | instant | low |
| **mammoth (.docx → HTML)** | **~90 %** | **~500 ms** | **medium** |
| LibreOffice (.docx → PDF) | 100 % | 2–5 s | high |

**Chosen: mammoth.** Good-enough structure preview for live updates during streaming. Final `.docx` export is pixel-perfect regardless via `docxtemplater`. A one-click "Preview as PDF" button triggers LibreOffice rendering on demand for pre-export verification.

### Placeholder strategy

Templates use `docxtemplater` syntax embedded in Word:

- `{project_name}` — simple text
- `{executive_summary}` — text or markdown
- `{#requirements}{id} — {title}{/requirements}` — table/list loop

Each template has an associated **placeholder definition** (JSON) listing key, label, type (`text` | `markdown` | `table` with columns), and an AI-facing description that guides what belongs in the field.

## Data Model

Four new tables (Azure SQL, following existing migration conventions in `shared/lib/db/migrations/`).

### `doc_templates`

| Column | Type | Notes |
|---|---|---|
| `id` | `UNIQUEIDENTIFIER` PK | |
| `name` | `NVARCHAR(200)` | e.g., "BRD Standard" |
| `document_type` | `NVARCHAR(10)` | `'brd'` or `'svd'` |
| `blob_url` | `NVARCHAR(500)` | Azure Blob URL to the `.docx` |
| `placeholders` | `NVARCHAR(MAX)` | JSON placeholder definitions |
| `created_by` | `NVARCHAR(255)` | |
| `created_at` / `updated_at` | `DATETIME2` | |
| `is_active` | `BIT DEFAULT 1` | soft-delete |

**Placeholder JSON shape:**

```json
[
  { "key": "project_name", "label": "Projektname", "type": "text",
    "description": "Kurzer Projektname, 2-5 Wörter" },
  { "key": "executive_summary", "label": "Executive Summary", "type": "markdown",
    "description": "Max 5 Sätze, Business-Kontext" },
  { "key": "requirements", "label": "Funktionale Anforderungen", "type": "table",
    "columns": [
      { "key": "id", "label": "ID" },
      { "key": "title", "label": "Titel" },
      { "key": "priority", "label": "Priorität", "enum": ["Must", "Should", "Could"] }
    ],
    "description": "Ableitbar aus Work Items, jede Requirement testbar formuliert" }
]
```

### `doc_sessions`

| Column | Type | Notes |
|---|---|---|
| `id` | `UNIQUEIDENTIFIER` PK | |
| `template_id` | `UNIQUEIDENTIFIER` FK → `doc_templates` | |
| `template_snapshot` | `NVARCHAR(MAX)` | frozen placeholder definition at session creation — protects against template changes mid-session |
| `title` | `NVARCHAR(300)` | user-editable session title |
| `placeholder_values` | `NVARCHAR(MAX)` | JSON of current fill state |
| `context_config` | `NVARCHAR(MAX)` | JSON: active work-item IDs, active file IDs, free text |
| `model` | `NVARCHAR(100)` | selected AI model |
| `created_by` | `NVARCHAR(255)` | |
| `workspace_id` | `UNIQUEIDENTIFIER` | tenant scoping |
| `created_at` / `updated_at` | `DATETIME2` | |

### `doc_session_messages`

| Column | Type | Notes |
|---|---|---|
| `id` | `UNIQUEIDENTIFIER` PK | |
| `session_id` | `UNIQUEIDENTIFIER` FK → `doc_sessions` ON DELETE CASCADE | |
| `role` | `NVARCHAR(20)` | `'user'` / `'assistant'` / `'system'` |
| `content` | `NVARCHAR(MAX)` | |
| `tool_calls` | `NVARCHAR(MAX)` | JSON, present when assistant issued `update_placeholders` |
| `created_at` | `DATETIME2` | |

### `doc_session_files`

| Column | Type | Notes |
|---|---|---|
| `id` | `UNIQUEIDENTIFIER` PK | |
| `session_id` | `UNIQUEIDENTIFIER` FK → `doc_sessions` ON DELETE CASCADE | |
| `filename` | `NVARCHAR(500)` | |
| `blob_url` | `NVARCHAR(500)` | |
| `mime_type` | `NVARCHAR(100)` | |
| `size_bytes` | `BIGINT` | |
| `extracted_text` | `NVARCHAR(MAX)` | parsed plain text for AI context |
| `is_active` | `BIT DEFAULT 1` | user toggle "include in context" |
| `created_at` | `DATETIME2` | |

### Row-Level Security
Follows existing pattern in `shared/lib/db/migrations/004_row_level_security.sql`. Users see only their own sessions (or workspace-scoped sessions, depending on tenant setup).

### Azure Blob Storage
- Container `doc-templates/` — template `.docx` files
- Container `doc-session-files/{session_id}/` — user uploads
- Fallback if Blob Storage is not yet provisioned: `VARBINARY(MAX)` columns. Decision deferred to implementation plan.

## User Flows

### Admin: Upload a template
1. Navigate to `/doc-generator/admin/templates`.
2. Click "Upload Template", select `.docx`, choose type (BRD / SVD), name it.
3. System parses the `.docx`, auto-detects `{...}` placeholders.
4. Admin fills the placeholder editor: label, type (text/markdown/table), AI description.
5. Save. Template becomes selectable in Session creation.

### User: Generate a document
1. Navigate to `/doc-generator`. See list of prior sessions + "New document" button.
2. Click "New document" → select BRD or SVD → select specific template.
3. Land on `/doc-generator/session/[id]` — 3-column layout.
4. Assemble context in the sidebar: pick work items (with filter / hierarchy tree), upload files, add free text.
5. Chat with AI. Initial AI message: "I see template X is loaded. Pick your context sources and tell me where to start, or type 'Fülle alles' for a full first draft."
6. AI responds with `update_placeholders` tool calls → placeholder values update → preview re-renders.
7. User refines via follow-up messages: "Section 3 needs more detail", "TC-004 stricter phrasing".
8. Optional: click "Preview as PDF" for pixel-perfect pre-export check.
9. Export: "📥 Word" or "📥 PDF".

### AI tool-use contract

The orchestrator exposes a single tool to the model:

```typescript
tool update_placeholders {
  updates: Array<{
    key: string,              // placeholder key from template_snapshot
    value: string | object | array,  // type depends on placeholder.type
    note?: string             // optional: shown in chat ("I updated the Executive Summary based on WI #1234")
  }>
}
```

- The model is instructed in the system prompt that *every* content update must go through this tool — plain assistant text is for dialogue only, not for document content.
- On receiving `tool_use`, the API route validates keys against `template_snapshot`, validates types, merges into `placeholder_values`, and returns success so the assistant can continue the turn.

## Scope Boundary — MVP vs. Later

**MVP includes:**
- Admin template management (upload, placeholder definition, delete)
- Session create / list / open / delete
- Sidebar tabs: Work Items (with filter + hierarchy), Dateien (PDF/DOCX/VTT/TXT/MD upload + parse), Freitext
- Token-counter badge
- Chat with streaming
- AI `update_placeholders` tool flow
- Live preview via `mammoth`
- Export `.docx` via `docxtemplater`
- PDF export via LibreOffice / Gotenberg (M5)

**Out of scope (MVP):**
- In-canvas editing (Phase 2)
- Explicit version history UI with restore (Phase 2 — chat-message history covers audit trail for MVP)
- Knowledge Base tab (UI shows "coming soon")
- Share links, comments (Phase 3)
- Realtime collab (not planned)

## Milestones

1. **M1 — Foundation (~0.5 w):** DB migration, Blob Storage, `/doc-generator/admin/templates` page, seed BRD + SVD templates.
2. **M2 — Session scaffold + export (~0.5 w):** Session list page, session detail with 3-column layout, empty preview via `mammoth`, export end-to-end (with empty placeholders).
3. **M3 — Context sidebar (~1 w):** All 3 MVP tabs populated (Work Items, Dateien, Freitext). Token counter. No AI yet.
4. **M4 — Chat + AI orchestrator (~1.5 w):** Chat UI with streaming, `update_placeholders` tool contract, live preview re-render on updates, proactive first message, "Fülle alles" happy path. **Release candidate.**
5. **M5 — Polish (~0.5 w):** PDF export, error handling (AI timeouts, oversized context, missing templates), RSM corporate-design pass, session rename / delete / duplicate.

Rough total: **~4 weeks** for one developer.

## Open Questions for Implementation Plan

1. Is Azure Blob Storage already provisioned in `rsm-nxs-*` resource groups? If not, `VARBINARY(MAX)` fallback.
2. Is there an existing admin permission (`admin` role from migration `009_seed_admin_users.sql`) we can reuse, or do we need a new `doc-generator-admin` tile permission?
3. Is Gotenberg / LibreOffice already available as a service in the deployment, or do we need to provision one for PDF rendering? (PDF is M5 — not blocking earlier milestones.)
4. Existing `shared/lib/ai/ai-service.ts` `generateCompletion` — does it already support tool-use, or do we need to extend it?

These are enumerated here so the implementation plan can resolve them before coding starts.

## Risks

- **Mammoth preview fidelity ≠ final Word fidelity** — users might see layout in preview that differs from exported `.docx`. Mitigation: "Preview as PDF" button for pre-export verification.
- **Token limits with large work-item sets + files** — a fully-loaded BRD context can exceed 128k tokens. Mitigation: token counter with warnings at 80 % and hard-block at 100 %. Summarization of work items before injection is a Phase 2 optimization.
- **Template author errors** — admin uploads template with typo in placeholder name. Mitigation: auto-detect step shows all detected placeholders; admin must confirm each one before save.
- **AI hallucinates placeholder keys** — model invents a key that isn't in the template. Mitigation: orchestrator validates every key in `update_placeholders` against `template_snapshot` and rejects invalid ones with a clear error back to the model.
