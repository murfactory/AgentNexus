# Doc Generator — M1 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the admin-managed Word template library for the Doc Generator — DB schema (all 4 tables), `.docx` upload with automatic placeholder detection, admin UI to edit placeholder metadata (label, type, AI description), and full CRUD for templates. No canvas, no AI, no session work yet — those come in M2–M5.

**Architecture:** Admins upload `.docx` files via a dedicated admin page. The server parses placeholders using `docxtemplater`'s zip/text API, returns the detected placeholders for the admin to annotate (label / type / description), then persists the `.docx` as `VARBINARY(MAX)` in a new `doc_templates` table along with the placeholder metadata JSON. The three session-related tables (`doc_sessions`, `doc_session_messages`, `doc_session_files`) are created in the same migration but have no code paths yet — they land pre-built so M2 doesn't need schema churn.

**Tech Stack:** Next.js 16 App Router, TypeScript, Azure SQL (mssql), `docxtemplater` + `pizzip` (new dependencies), Radix UI, Tailwind CSS v4, NextAuth v5. No test framework in the project — pure-function logic gets a standalone `ts-node` test script; UI/API verification is manual via browser + curl.

**Reference spec:** [2026-04-17-doc-generator-canvas-design.md](../specs/2026-04-17-doc-generator-canvas-design.md)

**Branch:** `improve/doc-generator-canvas` (already created from `main`)

---

## Resolved Open Questions from Spec

1. **Azure Blob Storage vs. VARBINARY(MAX)** — MVP uses `VARBINARY(MAX)`. Template `.docx` files are small (typical 30–200 KB) and the existing DB patterns already use `NVARCHAR(MAX)`/`VARBINARY(MAX)` freely. Migration to Blob Storage is a later optimization and not blocking any feature.
2. **Admin permission** — Reuse existing `user.role === "admin"` pattern from [workspace/users/route.ts:14](../../../app/api/workspace/users/route.ts#L14). A small helper `requireAdmin()` wraps it.
3. **Gotenberg / LibreOffice** — Not needed in M1 (PDF is M5).
4. **Tool-use in ai-service.ts** — Not needed in M1 (no AI yet).

## File Structure

**Create:**
- `shared/lib/db/migrations/015_doc_generator.sql` — all 4 tables + RLS policies for sessions
- `shared/lib/auth/admin-guard.ts` — `requireAdmin()` helper wrapping the existing pattern
- `features/doc-generator/lib/template-parser.ts` — pure function: extract placeholder keys from `.docx` buffer
- `features/doc-generator/lib/template-client.ts` — DB CRUD for `doc_templates`
- `features/doc-generator/lib/placeholder-schema.ts` — types + validation for the placeholders JSON
- `scripts/test-template-parser.mjs` — standalone ts-node test script for the parser
- `app/api/doc-generator/templates/parse/route.ts` — POST: upload `.docx`, return detected placeholders (no save)
- `app/api/doc-generator/templates/route.ts` — GET (list), POST (create)
- `app/api/doc-generator/templates/[id]/route.ts` — GET, PATCH, DELETE
- `features/doc-generator/components/admin/template-list.tsx` — list of existing templates
- `features/doc-generator/components/admin/template-upload-dialog.tsx` — modal: file-input + name + type + placeholder editor
- `features/doc-generator/components/admin/placeholder-editor.tsx` — per-placeholder label/type/description editor
- `features/doc-generator/components/admin/doc-generator-admin.tsx` — page-level component composing the above
- `app/[locale]/doc-generator/admin/templates/page.tsx` — Next route guarding with admin check

**Modify:**
- `package.json` — add `docxtemplater`, `pizzip` to dependencies
- `features/doc-generator/lib/types.ts` — extend with `DocTemplate`, `Placeholder` types
- `features/doc-generator/components/doc-generator-dashboard.tsx` — add "Templates verwalten" link visible to admins only (reads role from existing session context)

**Not modified in M1 (deferred):**
- `app/api/doc-generator/route.ts` — the existing generate endpoint stays as-is; M2–M4 replaces it
- `app/[locale]/doc-generator/page.tsx` — stays unchanged; M2 restructures to session list

---

## Task 1: Install dependencies

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install docxtemplater and pizzip**

```bash
cd Nexus-App
npm install docxtemplater@^3.50.0 pizzip@^3.1.7
```

- [ ] **Step 2: Verify installation**

```bash
cd Nexus-App
npm list docxtemplater pizzip
```

Expected: Both listed with installed version, no peer-dependency warnings.

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add package.json package-lock.json
git commit -m "chore(doc-generator): add docxtemplater + pizzip dependencies"
```

---

## Task 2: Create DB migration

**Files:**
- Create: `Nexus-App/shared/lib/db/migrations/015_doc_generator.sql`

> **Before starting:** run `ls Nexus-App/shared/lib/db/migrations/ | sort | tail -3` and confirm `014_dev_board_worker.sql` is the highest-numbered migration. If `015_*.sql` already exists (e.g., from a parallel merge), rename this file to the next free number (`016_doc_generator.sql`) and update the file path in all subsequent tasks that reference it.

- [ ] **Step 1: Write the migration file**

```sql
-- =============================================
-- 015: Doc Generator - Templates + Sessions
-- Creates doc_templates (used in M1) + doc_sessions/messages/files (M2+)
-- =============================================

-- ---------------------------------------------
-- doc_templates
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_templates') AND type = 'U')
BEGIN
    CREATE TABLE doc_templates (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        name NVARCHAR(200) NOT NULL,
        document_type NVARCHAR(10) NOT NULL CHECK (document_type IN ('brd', 'svd')),
        template_file VARBINARY(MAX) NOT NULL,
        file_name NVARCHAR(500) NOT NULL,
        placeholders NVARCHAR(MAX) NOT NULL DEFAULT '[]',
        created_by NVARCHAR(255) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        is_active BIT NOT NULL DEFAULT 1
    );

    CREATE INDEX IX_doc_templates_type_active ON doc_templates(document_type, is_active);
END
GO

-- ---------------------------------------------
-- doc_sessions (scaffold for M2)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_sessions') AND type = 'U')
BEGIN
    CREATE TABLE doc_sessions (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        template_id UNIQUEIDENTIFIER NOT NULL,
        template_snapshot NVARCHAR(MAX) NOT NULL,
        title NVARCHAR(300) NOT NULL DEFAULT N'Neues Dokument',
        placeholder_values NVARCHAR(MAX) NOT NULL DEFAULT '{}',
        context_config NVARCHAR(MAX) NOT NULL DEFAULT '{}',
        model NVARCHAR(100) NOT NULL DEFAULT 'azure-openai',
        created_by NVARCHAR(255) NOT NULL,
        workspace_id UNIQUEIDENTIFIER NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_sessions_template FOREIGN KEY (template_id) REFERENCES doc_templates(id)
    );

    CREATE INDEX IX_doc_sessions_user ON doc_sessions(created_by, updated_at DESC);
    CREATE INDEX IX_doc_sessions_workspace ON doc_sessions(workspace_id);
END
GO

-- ---------------------------------------------
-- doc_session_messages (scaffold for M4)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_session_messages') AND type = 'U')
BEGIN
    CREATE TABLE doc_session_messages (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
        content NVARCHAR(MAX) NULL,
        tool_calls NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_session_messages_session FOREIGN KEY (session_id) REFERENCES doc_sessions(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_doc_session_messages_session ON doc_session_messages(session_id, created_at);
END
GO

-- ---------------------------------------------
-- doc_session_files (scaffold for M3)
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('doc_session_files') AND type = 'U')
BEGIN
    CREATE TABLE doc_session_files (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        session_id UNIQUEIDENTIFIER NOT NULL,
        filename NVARCHAR(500) NOT NULL,
        file_blob VARBINARY(MAX) NULL,
        mime_type NVARCHAR(100) NOT NULL,
        size_bytes BIGINT NOT NULL,
        extracted_text NVARCHAR(MAX) NULL,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_doc_session_files_session FOREIGN KEY (session_id) REFERENCES doc_sessions(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_doc_session_files_session ON doc_session_files(session_id);
END
GO

-- ---------------------------------------------
-- RLS policy for sessions (user sees only own sessions)
-- Follows pattern from 004_row_level_security.sql
-- ---------------------------------------------
IF NOT EXISTS (SELECT * FROM sys.security_policies WHERE name = 'doc_sessions_rls')
BEGIN
    EXEC('
        CREATE SECURITY POLICY doc_sessions_rls
        ADD FILTER PREDICATE dbo.fn_user_email_matches(created_by) ON dbo.doc_sessions,
        ADD BLOCK PREDICATE dbo.fn_user_email_matches(created_by) ON dbo.doc_sessions AFTER INSERT
        WITH (STATE = ON);
    ');
END
GO
```

- [ ] **Step 2: Verify the file compiles (syntax check via dry-read in SQL Management)**

Run against a test DB or Azure Data Studio (optional sanity check). If no test DB handy: visually verify no typos — all table names lowercase-snake_case, all checks present, FK constraints point to correct tables.

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add shared/lib/db/migrations/015_doc_generator.sql
git commit -m "feat(doc-generator): add migration 015 for templates + sessions schema"
```

---

## Task 3: Run migration against local dev DB

**Files:** (no source changes — DB operation only)

- [ ] **Step 1: Run the migration**

Use Azure Data Studio or `sqlcmd` to execute [015_doc_generator.sql](../../../shared/lib/db/migrations/015_doc_generator.sql) against the local dev database configured in `.env.local` (`AZURE_SQL_SERVER` / `AZURE_SQL_DATABASE`).

Example via `sqlcmd`:

```bash
sqlcmd -S <server> -d <database> -U <user> -P <password> -i Nexus-App/shared/lib/db/migrations/015_doc_generator.sql
```

Expected: No errors. Four `CREATE TABLE` statements succeed, one security policy created.

- [ ] **Step 2: Verify tables exist**

```sql
SELECT name FROM sys.objects WHERE name IN ('doc_templates', 'doc_sessions', 'doc_session_messages', 'doc_session_files') AND type = 'U';
```

Expected: 4 rows returned.

- [ ] **Step 3: Check the RLS policy**

```sql
SELECT name, is_enabled FROM sys.security_policies WHERE name = 'doc_sessions_rls';
```

Expected: 1 row, `is_enabled = 1`.

No commit (no code changes in this task).

---

## Task 4: Extend types.ts with template types

**Files:**
- Modify: `Nexus-App/features/doc-generator/lib/types.ts`

- [ ] **Step 1: Append new types to `types.ts`**

Add the following at the end of the existing file, after the `WI_COLORS` export:

```typescript
// ── Template Types ─────────────────────────────────────────────

export type PlaceholderType = "text" | "markdown" | "table";

export interface PlaceholderColumn {
    key: string;
    label: string;
    enum?: string[];
}

export interface Placeholder {
    key: string;                      // matches {key} or {#key}...{/key} in .docx
    label: string;                    // UI label shown to users
    type: PlaceholderType;
    description: string;              // AI instruction for this placeholder
    columns?: PlaceholderColumn[];    // only for type === "table"
}

export interface DocTemplate {
    id: string;
    name: string;
    documentType: DocumentType;
    fileName: string;
    placeholders: Placeholder[];
    createdBy: string;
    createdAt: string;
    updatedAt: string;
    isActive: boolean;
}

// Upload request (multipart/form-data): file + name + documentType
// Placeholder definitions are attached AFTER the parse step

export interface TemplateParseResponse {
    success: boolean;
    detectedKeys?: string[];          // raw placeholder keys found in .docx
    error?: string;
}

export interface TemplateCreateRequest {
    name: string;
    documentType: DocumentType;
    fileBase64: string;               // .docx bytes, base64
    fileName: string;
    placeholders: Placeholder[];
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd Nexus-App
npx tsc --noEmit
```

Expected: No errors in `features/doc-generator/lib/types.ts`. (Unrelated pre-existing errors elsewhere in the project are OK — note any you see but do not fix them.)

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add features/doc-generator/lib/types.ts
git commit -m "feat(doc-generator): add template + placeholder types"
```

---

## Task 5: Placeholder parser — pure function + test

**Files:**
- Create: `Nexus-App/features/doc-generator/lib/template-parser.ts`
- Create: `Nexus-App/scripts/test-template-parser.mjs`

**Design:** Use `pizzip` + `docxtemplater` to open the .docx, call `.getFullText()`, then regex out placeholder keys. Supports simple `{key}`, loop `{#key}...{/key}`, and inverted `{^key}...{/key}`. Returns de-duplicated keys sorted alphabetically.

- [ ] **Step 1: Write the parser**

Create `Nexus-App/features/doc-generator/lib/template-parser.ts`:

```typescript
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

/**
 * Extracts placeholder keys from a .docx file buffer.
 *
 * Recognizes:
 *   - simple: {name}
 *   - loop open: {#items} / close: {/items} / inverted: {^items}
 *
 * Returns de-duplicated, alphabetically sorted keys.
 * Throws if the buffer is not a valid .docx.
 */
export function extractPlaceholderKeys(docxBuffer: Buffer): string[] {
    const zip = new PizZip(docxBuffer);
    // Instantiate to validate the .docx structure; we only need the full text
    const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        // delimiters stay default: { and }
    });

    const fullText = doc.getFullText();

    // Match {key}, {#key}, {/key}, {^key} — reject {{...}} and nested braces
    const regex = /\{[#/^]?([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
    const keys = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = regex.exec(fullText)) !== null) {
        keys.add(match[1]);
    }

    return [...keys].sort();
}
```

- [ ] **Step 2: Write a minimal test fixture**

Word's .docx is a zip of XML. For testing we build one in-memory with known placeholders. Create `Nexus-App/scripts/test-template-parser.mjs`:

```javascript
// Standalone test for extractPlaceholderKeys.
// Run: node --experimental-vm-modules --import tsx/esm Nexus-App/scripts/test-template-parser.mjs
// Or:  cd Nexus-App && npx tsx scripts/test-template-parser.mjs

import PizZip from "pizzip";
import { extractPlaceholderKeys } from "../features/doc-generator/lib/template-parser.ts";

// Minimal valid .docx structure (word/document.xml + [Content_Types].xml + _rels/.rels)
function buildDocx(bodyText) {
    const zip = new PizZip();
    zip.file("[Content_Types].xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);

    zip.folder("_rels").file(".rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);

    zip.folder("word").file("document.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t xml:space="preserve">${bodyText}</w:t></w:r></w:p>
  </w:body>
</w:document>`);

    return zip.generate({ type: "nodebuffer" });
}

function assertEqual(actual, expected, label) {
    const actualJson = JSON.stringify(actual);
    const expectedJson = JSON.stringify(expected);
    if (actualJson !== expectedJson) {
        console.error(`FAIL: ${label}`);
        console.error(`  expected: ${expectedJson}`);
        console.error(`  actual:   ${actualJson}`);
        process.exit(1);
    } else {
        console.log(`PASS: ${label}`);
    }
}

// Test 1: simple placeholders
{
    const buf = buildDocx("Hello {name}, welcome to {project}!");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["name", "project"], "simple placeholders");
}

// Test 2: loop + simple
{
    const buf = buildDocx("Project: {project_name}. Requirements: {#requirements}{id}{/requirements}");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["id", "project_name", "requirements"], "loop + simple");
}

// Test 3: deduplication
{
    const buf = buildDocx("{name} and {name} again, and {name} once more");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["name"], "deduplication");
}

// Test 4: inverted section
{
    const buf = buildDocx("{^empty}No data{/empty}");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["empty"], "inverted section");
}

// Test 5: no placeholders
{
    const buf = buildDocx("Just plain text here.");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, [], "no placeholders");
}

console.log("\nAll parser tests passed.");
```

- [ ] **Step 3: Install tsx dev dependency for the test script**

```bash
cd Nexus-App
npm install --save-dev tsx
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
cd Nexus-App
npx tsx scripts/test-template-parser.mjs
```

Expected output:

```
PASS: simple placeholders
PASS: loop + simple
PASS: deduplication
PASS: inverted section
PASS: no placeholders

All parser tests passed.
```

- [ ] **Step 5: Commit**

```bash
cd Nexus-App
git add features/doc-generator/lib/template-parser.ts scripts/test-template-parser.mjs package.json package-lock.json
git commit -m "feat(doc-generator): add template placeholder parser with tests"
```

---

## Task 6: Admin guard helper

**Files:**
- Create: `Nexus-App/shared/lib/auth/admin-guard.ts`

- [ ] **Step 1: Write the guard**

```typescript
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";

/**
 * Checks if the current session user has the admin role.
 * Returns null if allowed, or a NextResponse 401/403 if denied.
 *
 * Companion to requireTileAccess — used for routes that are admin-only
 * regardless of tile permissions (e.g., template management).
 */
export async function requireAdmin(): Promise<NextResponse | null> {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") {
        return NextResponse.json({ error: "Forbidden: Admin only" }, { status: 403 });
    }

    return null;
}
```

- [ ] **Step 2: Commit**

```bash
cd Nexus-App
git add shared/lib/auth/admin-guard.ts
git commit -m "feat(auth): add requireAdmin helper for admin-only routes"
```

---

## Task 7: Placeholder validation schema

**Files:**
- Create: `Nexus-App/features/doc-generator/lib/placeholder-schema.ts`

- [ ] **Step 1: Write the validator**

```typescript
import type { Placeholder, PlaceholderType } from "./types";

const VALID_TYPES: PlaceholderType[] = ["text", "markdown", "table"];
const KEY_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export interface ValidationError {
    index: number;
    field: string;
    message: string;
}

/**
 * Validates a Placeholder[] payload.
 * Returns an empty array if valid, or a list of errors.
 */
export function validatePlaceholders(placeholders: unknown): ValidationError[] {
    const errors: ValidationError[] = [];

    if (!Array.isArray(placeholders)) {
        return [{ index: -1, field: "root", message: "placeholders must be an array" }];
    }

    const seenKeys = new Set<string>();

    placeholders.forEach((p, i) => {
        if (typeof p !== "object" || p === null) {
            errors.push({ index: i, field: "root", message: "must be an object" });
            return;
        }
        const ph = p as Partial<Placeholder>;

        if (typeof ph.key !== "string" || !KEY_REGEX.test(ph.key)) {
            errors.push({ index: i, field: "key", message: "must match /^[a-zA-Z_][a-zA-Z0-9_]*$/" });
        } else if (seenKeys.has(ph.key)) {
            errors.push({ index: i, field: "key", message: `duplicate key '${ph.key}'` });
        } else {
            seenKeys.add(ph.key);
        }

        if (typeof ph.label !== "string" || ph.label.trim().length === 0) {
            errors.push({ index: i, field: "label", message: "must be a non-empty string" });
        }

        if (typeof ph.type !== "string" || !VALID_TYPES.includes(ph.type as PlaceholderType)) {
            errors.push({ index: i, field: "type", message: `must be one of ${VALID_TYPES.join(", ")}` });
        }

        if (typeof ph.description !== "string") {
            errors.push({ index: i, field: "description", message: "must be a string (use empty string if unused)" });
        }

        if (ph.type === "table") {
            if (!Array.isArray(ph.columns) || ph.columns.length === 0) {
                errors.push({ index: i, field: "columns", message: "table type requires non-empty columns array" });
            } else {
                ph.columns.forEach((col, ci) => {
                    if (typeof col?.key !== "string" || !KEY_REGEX.test(col.key)) {
                        errors.push({ index: i, field: `columns[${ci}].key`, message: "must match key regex" });
                    }
                    if (typeof col?.label !== "string" || col.label.trim().length === 0) {
                        errors.push({ index: i, field: `columns[${ci}].label`, message: "must be non-empty" });
                    }
                });
            }
        }
    });

    return errors;
}
```

- [ ] **Step 2: Commit**

```bash
cd Nexus-App
git add features/doc-generator/lib/placeholder-schema.ts
git commit -m "feat(doc-generator): add placeholder payload validation"
```

---

## Task 8: DB client for doc_templates

**Files:**
- Create: `Nexus-App/features/doc-generator/lib/template-client.ts`

- [ ] **Step 1: Write the CRUD client**

```typescript
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { DocTemplate, DocumentType, Placeholder } from "./types";

function parseJson<T>(value: string | null, fallback: T): T {
    if (!value) return fallback;
    try { return JSON.parse(value); } catch { return fallback; }
}

function rowToTemplate(row: any): DocTemplate {
    return {
        id: row.id,
        name: row.name,
        documentType: row.document_type as DocumentType,
        fileName: row.file_name,
        placeholders: parseJson<Placeholder[]>(row.placeholders, []),
        createdBy: row.created_by,
        createdAt: row.created_at?.toISOString?.() ?? String(row.created_at),
        updatedAt: row.updated_at?.toISOString?.() ?? String(row.updated_at),
        isActive: !!row.is_active,
    };
}

export async function listTemplates(includeInactive = false): Promise<DocTemplate[]> {
    const pool = await getPool();
    const where = includeInactive ? "" : "WHERE is_active = 1";
    const result = await pool.request().query(`
        SELECT id, name, document_type, file_name, placeholders, created_by, created_at, updated_at, is_active
        FROM doc_templates
        ${where}
        ORDER BY document_type, name
    `);
    return result.recordset.map(rowToTemplate);
}

export async function getTemplate(id: string): Promise<DocTemplate | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`
            SELECT id, name, document_type, file_name, placeholders, created_by, created_at, updated_at, is_active
            FROM doc_templates
            WHERE id = @id
        `);
    const row = result.recordset[0];
    return row ? rowToTemplate(row) : null;
}

export async function getTemplateFileBuffer(id: string): Promise<Buffer | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT template_file FROM doc_templates WHERE id = @id AND is_active = 1");
    const row = result.recordset[0];
    return row?.template_file ? Buffer.from(row.template_file) : null;
}

export interface CreateTemplateInput {
    name: string;
    documentType: DocumentType;
    fileBuffer: Buffer;
    fileName: string;
    placeholders: Placeholder[];
    createdBy: string;
}

export async function createTemplate(input: CreateTemplateInput): Promise<DocTemplate> {
    const pool = await getPool();
    const id = crypto.randomUUID();
    await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("name", sql.NVarChar(200), input.name)
        .input("documentType", sql.NVarChar(10), input.documentType)
        .input("templateFile", sql.VarBinary(sql.MAX), input.fileBuffer)
        .input("fileName", sql.NVarChar(500), input.fileName)
        .input("placeholders", sql.NVarChar(sql.MAX), JSON.stringify(input.placeholders))
        .input("createdBy", sql.NVarChar(255), input.createdBy)
        .query(`
            INSERT INTO doc_templates (id, name, document_type, template_file, file_name, placeholders, created_by)
            VALUES (@id, @name, @documentType, @templateFile, @fileName, @placeholders, @createdBy)
        `);
    const created = await getTemplate(id);
    if (!created) throw new Error("Template insert failed");
    return created;
}

export interface UpdateTemplateInput {
    name?: string;
    placeholders?: Placeholder[];
    isActive?: boolean;
}

export async function updateTemplate(id: string, input: UpdateTemplateInput): Promise<DocTemplate | null> {
    const pool = await getPool();
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const req = pool.request().input("id", sql.UniqueIdentifier, id);

    if (input.name !== undefined) {
        sets.push("name = @name");
        req.input("name", sql.NVarChar(200), input.name);
    }
    if (input.placeholders !== undefined) {
        sets.push("placeholders = @placeholders");
        req.input("placeholders", sql.NVarChar(sql.MAX), JSON.stringify(input.placeholders));
    }
    if (input.isActive !== undefined) {
        sets.push("is_active = @isActive");
        req.input("isActive", sql.Bit, input.isActive ? 1 : 0);
    }

    await req.query(`UPDATE doc_templates SET ${sets.join(", ")} WHERE id = @id`);
    return getTemplate(id);
}

export async function deleteTemplate(id: string): Promise<boolean> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("UPDATE doc_templates SET is_active = 0, updated_at = GETUTCDATE() WHERE id = @id");
    return result.rowsAffected[0] > 0;
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd Nexus-App
npx tsc --noEmit
```

Expected: No new errors in the new file.

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add features/doc-generator/lib/template-client.ts
git commit -m "feat(doc-generator): add DB client for doc_templates CRUD"
```

---

## Task 9: API route — parse uploaded .docx

**Files:**
- Create: `Nexus-App/app/api/doc-generator/templates/parse/route.ts`

**Purpose:** Admin uploads a `.docx` without saving it yet. Server extracts placeholder keys and returns them so the UI can show the placeholder editor pre-filled.

- [ ] **Step 1: Write the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { extractPlaceholderKeys } from "@/features/doc-generator/lib/template-parser";
import type { TemplateParseResponse } from "@/features/doc-generator/lib/types";

export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * POST /api/doc-generator/templates/parse
 * Accepts multipart/form-data with field "file" (.docx).
 * Returns { success, detectedKeys } or { success: false, error }.
 */
export async function POST(req: NextRequest): Promise<NextResponse<TemplateParseResponse>> {
    const denied = await requireAdmin();
    if (denied) return denied as unknown as NextResponse<TemplateParseResponse>;

    try {
        const form = await req.formData();
        const file = form.get("file");

        if (!(file instanceof File)) {
            return NextResponse.json({ success: false, error: "file field missing or not a file" }, { status: 400 });
        }
        if (!file.name.toLowerCase().endsWith(".docx")) {
            return NextResponse.json({ success: false, error: "only .docx accepted" }, { status: 400 });
        }
        if (file.size === 0) {
            return NextResponse.json({ success: false, error: "file is empty" }, { status: 400 });
        }
        if (file.size > MAX_BYTES) {
            return NextResponse.json({ success: false, error: `file too large (max ${MAX_BYTES} bytes)` }, { status: 400 });
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const detectedKeys = extractPlaceholderKeys(buffer);

        return NextResponse.json({ success: true, detectedKeys });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Parse failed";
        console.error("[doc-generator/templates/parse] error:", err);
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}
```

- [ ] **Step 2: Manual verification via curl**

Start the dev server in another terminal:

```bash
cd Nexus-App && npm run dev
```

Use a small `.docx` file with known placeholders (any Word doc with `{name}` etc. in it). Then:

```bash
# Assumes SKIP_AUTH=true in .env.local OR you've signed in as admin
curl -X POST http://localhost:3000/api/doc-generator/templates/parse \
  -F "file=@/path/to/test-template.docx"
```

Expected response: `{"success":true,"detectedKeys":["name",...]}` listing the placeholders in your test file.

Test the auth guard:

```bash
# Sign out (or run without SKIP_AUTH). Expected: 401 or 403.
curl -i -X POST http://localhost:3000/api/doc-generator/templates/parse \
  -F "file=@/path/to/test-template.docx"
```

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add app/api/doc-generator/templates/parse/route.ts
git commit -m "feat(doc-generator): add POST /templates/parse endpoint for placeholder detection"
```

---

## Task 10: API route — list + create templates

**Files:**
- Create: `Nexus-App/app/api/doc-generator/templates/route.ts`

- [ ] **Step 1: Write the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listTemplates, createTemplate } from "@/features/doc-generator/lib/template-client";
import { validatePlaceholders } from "@/features/doc-generator/lib/placeholder-schema";
import type { DocumentType, TemplateCreateRequest } from "@/features/doc-generator/lib/types";

export const runtime = "nodejs";

/**
 * GET /api/doc-generator/templates
 * Returns active templates. Any doc-generator user can list (to pick one in M2).
 */
export async function GET() {
    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    const templates = await listTemplates(false);
    // Don't leak the binary file content to list consumers
    return NextResponse.json(templates);
}

/**
 * POST /api/doc-generator/templates
 * Admin-only. Body: { name, documentType, fileBase64, fileName, placeholders }
 */
export async function POST(req: NextRequest) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const session = await auth();
    const createdBy = session?.user?.email ?? "unknown";

    let body: TemplateCreateRequest;
    try {
        body = await req.json() as TemplateCreateRequest;
    } catch {
        return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
    }

    if (typeof body.name !== "string" || body.name.trim().length === 0) {
        return NextResponse.json({ error: "name is required" }, { status: 400 });
    }
    const docType: DocumentType = body.documentType;
    if (docType !== "brd" && docType !== "svd") {
        return NextResponse.json({ error: "documentType must be 'brd' or 'svd'" }, { status: 400 });
    }
    if (typeof body.fileBase64 !== "string" || body.fileBase64.length === 0) {
        return NextResponse.json({ error: "fileBase64 is required" }, { status: 400 });
    }
    if (typeof body.fileName !== "string" || !body.fileName.toLowerCase().endsWith(".docx")) {
        return NextResponse.json({ error: "fileName must end with .docx" }, { status: 400 });
    }

    const placeholderErrors = validatePlaceholders(body.placeholders);
    if (placeholderErrors.length > 0) {
        return NextResponse.json({ error: "invalid placeholders", details: placeholderErrors }, { status: 400 });
    }

    let fileBuffer: Buffer;
    try {
        fileBuffer = Buffer.from(body.fileBase64, "base64");
    } catch {
        return NextResponse.json({ error: "fileBase64 is not valid base64" }, { status: 400 });
    }
    if (fileBuffer.length === 0) {
        return NextResponse.json({ error: "decoded file is empty" }, { status: 400 });
    }

    const created = await createTemplate({
        name: body.name.trim(),
        documentType: docType,
        fileBuffer,
        fileName: body.fileName,
        placeholders: body.placeholders,
        createdBy,
    });

    return NextResponse.json(created, { status: 201 });
}
```

- [ ] **Step 2: Manual verification**

With dev server running:

```bash
# List (should succeed with empty array if DB is clean)
curl -i http://localhost:3000/api/doc-generator/templates

# Create (admin only) — requires valid session; test with minimal payload
# Generate base64 of a tiny .docx:
base64 -i /path/to/test-template.docx > /tmp/tpl.b64

curl -X POST http://localhost:3000/api/doc-generator/templates \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Test Template\",\"documentType\":\"brd\",\"fileBase64\":\"$(cat /tmp/tpl.b64)\",\"fileName\":\"test.docx\",\"placeholders\":[{\"key\":\"name\",\"label\":\"Name\",\"type\":\"text\",\"description\":\"\"}]}"
```

Expected: 201 Created with the new template JSON (no `template_file` binary leaked).

Re-run GET: should now list one template.

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add app/api/doc-generator/templates/route.ts
git commit -m "feat(doc-generator): add GET/POST /templates endpoints"
```

---

## Task 11: API route — read, update, soft-delete single template

**Files:**
- Create: `Nexus-App/app/api/doc-generator/templates/[id]/route.ts`

- [ ] **Step 1: Write the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getTemplate, getTemplateFileBuffer, updateTemplate, deleteTemplate } from "@/features/doc-generator/lib/template-client";
import { validatePlaceholders } from "@/features/doc-generator/lib/placeholder-schema";
import type { Placeholder } from "@/features/doc-generator/lib/types";

export const runtime = "nodejs";

interface RouteContext {
    params: Promise<{ id: string }>;
}

/**
 * GET /api/doc-generator/templates/[id]
 * Any user with doc-generator tile access — returns metadata.
 * Query param ?file=1 returns the .docx binary (admin only, for download/preview).
 */
export async function GET(req: NextRequest, ctx: RouteContext) {
    const { id } = await ctx.params;
    const wantFile = req.nextUrl.searchParams.get("file") === "1";

    if (wantFile) {
        const denied = await requireAdmin();
        if (denied) return denied;

        const buffer = await getTemplateFileBuffer(id);
        if (!buffer) return NextResponse.json({ error: "not found" }, { status: 404 });

        const template = await getTemplate(id);
        const fileName = template?.fileName ?? "template.docx";

        return new NextResponse(new Uint8Array(buffer), {
            status: 200,
            headers: {
                "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "Content-Disposition": `attachment; filename="${fileName}"`,
            },
        });
    }

    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    const template = await getTemplate(id);
    if (!template || !template.isActive) {
        return NextResponse.json({ error: "not found" }, { status: 404 });
    }
    return NextResponse.json(template);
}

/**
 * PATCH /api/doc-generator/templates/[id]
 * Admin-only. Body: { name?, placeholders?, isActive? }
 */
export async function PATCH(req: NextRequest, ctx: RouteContext) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const { id } = await ctx.params;

    let body: { name?: string; placeholders?: Placeholder[]; isActive?: boolean };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
    }

    if (body.placeholders !== undefined) {
        const errs = validatePlaceholders(body.placeholders);
        if (errs.length > 0) {
            return NextResponse.json({ error: "invalid placeholders", details: errs }, { status: 400 });
        }
    }

    const updated = await updateTemplate(id, {
        name: body.name?.trim(),
        placeholders: body.placeholders,
        isActive: body.isActive,
    });
    if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json(updated);
}

/**
 * DELETE /api/doc-generator/templates/[id]
 * Admin-only. Soft-delete (is_active = 0).
 */
export async function DELETE(_req: NextRequest, ctx: RouteContext) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const { id } = await ctx.params;
    const ok = await deleteTemplate(id);
    if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ success: true });
}
```

- [ ] **Step 2: Manual verification**

Using the template ID from Task 10 (call it `<ID>`):

```bash
# Read metadata
curl http://localhost:3000/api/doc-generator/templates/<ID>

# Update name
curl -X PATCH http://localhost:3000/api/doc-generator/templates/<ID> \
  -H "Content-Type: application/json" \
  -d '{"name":"Updated Name"}'

# Download the .docx (admin only)
curl -o downloaded.docx "http://localhost:3000/api/doc-generator/templates/<ID>?file=1"

# Soft-delete
curl -X DELETE http://localhost:3000/api/doc-generator/templates/<ID>

# Re-list — should be absent
curl http://localhost:3000/api/doc-generator/templates
```

Expected: all operations succeed; deleted template no longer appears in the list.

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add app/api/doc-generator/templates/[id]/route.ts
git commit -m "feat(doc-generator): add GET/PATCH/DELETE /templates/[id] endpoints"
```

---

## Task 12: Placeholder editor component

**Files:**
- Create: `Nexus-App/features/doc-generator/components/admin/placeholder-editor.tsx`

- [ ] **Step 1: Write the component**

```typescript
"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import type { Placeholder, PlaceholderType, PlaceholderColumn } from "../../lib/types";

interface Props {
    value: Placeholder[];
    onChange: (next: Placeholder[]) => void;
}

/**
 * Editor for the placeholder definitions of a template.
 * Used inside the upload dialog and when editing an existing template.
 */
export function PlaceholderEditor({ value, onChange }: Props) {
    const updateAt = (i: number, patch: Partial<Placeholder>) => {
        const next = value.slice();
        next[i] = { ...next[i], ...patch };
        onChange(next);
    };

    const updateColumns = (i: number, cols: PlaceholderColumn[]) => {
        updateAt(i, { columns: cols });
    };

    return (
        <div className="space-y-3">
            {value.length === 0 && (
                <p className="text-sm text-slate-500 italic">
                    Keine Platzhalter erkannt. Füge die .docx-Datei mit {"{platzhalter}"}-Syntax hinzu.
                </p>
            )}

            {value.map((p, i) => (
                <div key={p.key + i} className="border border-slate-800 rounded-lg p-3 space-y-2 bg-slate-900/40">
                    <div className="flex items-center justify-between gap-2">
                        <code className="text-xs text-rose-300 bg-slate-800 px-2 py-0.5 rounded">
                            {"{" + p.key + "}"}
                        </code>
                        <Select value={p.type} onValueChange={(v) => updateAt(i, { type: v as PlaceholderType, columns: v === "table" ? (p.columns ?? [{ key: "col1", label: "Spalte 1" }]) : undefined })}>
                            <SelectTrigger className="w-32 h-8 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="text">Text</SelectItem>
                                <SelectItem value="markdown">Markdown</SelectItem>
                                <SelectItem value="table">Tabelle (Loop)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <Input
                        placeholder="Label (z.B. Executive Summary)"
                        value={p.label}
                        onChange={(e) => updateAt(i, { label: e.target.value })}
                        className="h-8 text-sm"
                    />

                    <Textarea
                        placeholder="Beschreibung für die KI (was soll hier stehen?)"
                        value={p.description}
                        onChange={(e) => updateAt(i, { description: e.target.value })}
                        className="min-h-[60px] text-sm"
                    />

                    {p.type === "table" && (
                        <ColumnsEditor
                            value={p.columns ?? []}
                            onChange={(cols) => updateColumns(i, cols)}
                        />
                    )}
                </div>
            ))}
        </div>
    );
}

function ColumnsEditor({ value, onChange }: { value: PlaceholderColumn[]; onChange: (next: PlaceholderColumn[]) => void }) {
    const add = () => onChange([...value, { key: `col${value.length + 1}`, label: `Spalte ${value.length + 1}` }]);
    const remove = (i: number) => onChange(value.filter((_, idx) => idx !== i));
    const update = (i: number, patch: Partial<PlaceholderColumn>) => {
        const next = value.slice();
        next[i] = { ...next[i], ...patch };
        onChange(next);
    };

    return (
        <div className="space-y-1 border-l-2 border-slate-800 pl-3">
            <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Spalten</span>
                <Button type="button" variant="ghost" size="sm" onClick={add} className="h-6 text-xs">
                    <Plus className="w-3 h-3 mr-1" />
                    Spalte
                </Button>
            </div>
            {value.map((col, i) => (
                <div key={i} className="flex gap-1 items-center">
                    <Input
                        placeholder="key"
                        value={col.key}
                        onChange={(e) => update(i, { key: e.target.value })}
                        className="h-7 text-xs w-24"
                    />
                    <Input
                        placeholder="Label"
                        value={col.label}
                        onChange={(e) => update(i, { label: e.target.value })}
                        className="h-7 text-xs flex-1"
                    />
                    <Button type="button" variant="ghost" size="icon" onClick={() => remove(i)} className="h-7 w-7">
                        <Trash2 className="w-3 h-3" />
                    </Button>
                </div>
            ))}
        </div>
    );
}
```

- [ ] **Step 2: Commit**

`shared/components/ui/input.tsx` and `shared/components/ui/select.tsx` both already exist in the repo — no additional primitives needed.

```bash
cd Nexus-App
git add features/doc-generator/components/admin/placeholder-editor.tsx
git commit -m "feat(doc-generator): add placeholder editor component"
```

---

## Task 13: Template upload dialog

**Files:**
- Create: `Nexus-App/features/doc-generator/components/admin/template-upload-dialog.tsx`

- [ ] **Step 1: Write the dialog**

```typescript
"use client";

import { useState } from "react";
import { Upload, Loader2, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { PlaceholderEditor } from "./placeholder-editor";
import type { DocumentType, Placeholder, TemplateParseResponse, DocTemplate } from "../../lib/types";

interface Props {
    onCreated: (template: DocTemplate) => void;
    trigger?: React.ReactNode;
}

export function TemplateUploadDialog({ onCreated, trigger }: Props) {
    const [open, setOpen] = useState(false);
    const [name, setName] = useState("");
    const [docType, setDocType] = useState<DocumentType>("brd");
    const [file, setFile] = useState<File | null>(null);
    const [placeholders, setPlaceholders] = useState<Placeholder[]>([]);
    const [parsing, setParsing] = useState(false);
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const reset = () => {
        setName("");
        setDocType("brd");
        setFile(null);
        setPlaceholders([]);
        setError(null);
    };

    const handleFileChange = async (f: File | null) => {
        setFile(f);
        setError(null);
        if (!f) {
            setPlaceholders([]);
            return;
        }
        setParsing(true);
        try {
            const fd = new FormData();
            fd.append("file", f);
            const res = await fetch("/api/doc-generator/templates/parse", { method: "POST", body: fd });
            const data: TemplateParseResponse = await res.json();
            if (!data.success) {
                setError(data.error ?? "Parsing fehlgeschlagen");
                setPlaceholders([]);
                return;
            }
            const keys = data.detectedKeys ?? [];
            setPlaceholders(keys.map((k) => ({
                key: k,
                label: k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
                type: "text" as const,
                description: "",
            })));
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler");
        } finally {
            setParsing(false);
        }
    };

    const fileToBase64 = (f: File): Promise<string> =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const result = reader.result as string;
                resolve(result.split(",")[1]);
            };
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(f);
        });

    const handleSubmit = async () => {
        if (!file || !name.trim()) {
            setError("Name und Datei sind erforderlich");
            return;
        }
        setCreating(true);
        setError(null);
        try {
            const fileBase64 = await fileToBase64(file);
            const res = await fetch("/api/doc-generator/templates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: name.trim(), documentType: docType, fileBase64, fileName: file.name, placeholders }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error ?? "Erstellung fehlgeschlagen");
                return;
            }
            onCreated(data);
            reset();
            setOpen(false);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Fehler");
        } finally {
            setCreating(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
            <DialogTrigger asChild>
                {trigger ?? <Button><Upload className="w-4 h-4 mr-2" />Vorlage hochladen</Button>}
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Neue Vorlage hochladen</DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="flex gap-2">
                        <Select value={docType} onValueChange={(v) => setDocType(v as DocumentType)}>
                            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="brd">BRD</SelectItem>
                                <SelectItem value="svd">SVD</SelectItem>
                            </SelectContent>
                        </Select>
                        <Input
                            placeholder="Name (z.B. BRD Standard)"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="flex-1"
                        />
                    </div>

                    <div>
                        <label className="block text-sm text-slate-400 mb-1">Word-Vorlage (.docx)</label>
                        <input
                            type="file"
                            accept=".docx"
                            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                            className="block w-full text-sm text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded file:border-0 file:bg-slate-800 file:text-white hover:file:bg-slate-700"
                        />
                        {file && (
                            <p className="text-xs text-slate-500 mt-1">
                                <FileText className="w-3 h-3 inline mr-1" />
                                {file.name} ({(file.size / 1024).toFixed(1)} KB)
                            </p>
                        )}
                    </div>

                    {parsing && (
                        <div className="flex items-center gap-2 text-sm text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Platzhalter werden erkannt...
                        </div>
                    )}

                    {placeholders.length > 0 && (
                        <div>
                            <h3 className="text-sm font-medium text-slate-300 mb-2">
                                Erkannte Platzhalter ({placeholders.length})
                            </h3>
                            <PlaceholderEditor value={placeholders} onChange={setPlaceholders} />
                        </div>
                    )}

                    {error && (
                        <div className="p-2 rounded bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
                            {error}
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                        <Button variant="ghost" onClick={() => { reset(); setOpen(false); }} disabled={creating}>
                            Abbrechen
                        </Button>
                        <Button onClick={handleSubmit} disabled={creating || parsing || !file || !name.trim()}>
                            {creating && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Speichern
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 2: Commit**

`shared/components/ui/dialog.tsx` already exists — no wrapper needed.

```bash
cd Nexus-App
git add features/doc-generator/components/admin/template-upload-dialog.tsx
git commit -m "feat(doc-generator): add template upload dialog"
```

---

## Task 14: Template list component

**Files:**
- Create: `Nexus-App/features/doc-generator/components/admin/template-list.tsx`

- [ ] **Step 1: Write the component**

```typescript
"use client";

import { useState } from "react";
import { FileText, ClipboardCheck, Trash2, Download, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import type { DocTemplate } from "../../lib/types";

interface Props {
    templates: DocTemplate[];
    onDeleted: (id: string) => void;
}

export function TemplateList({ templates, onDeleted }: Props) {
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleDelete = async (id: string, name: string) => {
        if (!confirm(`Vorlage "${name}" wirklich löschen?`)) return;
        setDeletingId(id);
        setError(null);
        try {
            const res = await fetch(`/api/doc-generator/templates/${id}`, { method: "DELETE" });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error ?? "Löschen fehlgeschlagen");
                return;
            }
            onDeleted(id);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler");
        } finally {
            setDeletingId(null);
        }
    };

    const grouped = { brd: templates.filter((t) => t.documentType === "brd"), svd: templates.filter((t) => t.documentType === "svd") };

    return (
        <div className="space-y-6">
            {error && (
                <div className="p-2 rounded bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                    {error}
                </div>
            )}

            {(["brd", "svd"] as const).map((type) => (
                <section key={type}>
                    <div className="flex items-center gap-2 mb-3">
                        {type === "brd" ? <FileText className="w-4 h-4 text-rose-400" /> : <ClipboardCheck className="w-4 h-4 text-emerald-400" />}
                        <h2 className="font-semibold text-white">
                            {type === "brd" ? "Business Requirements Documents" : "Solution Verification Documents"}
                        </h2>
                        <Badge variant="outline" className="text-xs">{grouped[type].length}</Badge>
                    </div>

                    {grouped[type].length === 0 ? (
                        <p className="text-sm text-slate-500 italic">Keine {type.toUpperCase()}-Vorlagen vorhanden.</p>
                    ) : (
                        <div className="space-y-2">
                            {grouped[type].map((t) => (
                                <div key={t.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-800 bg-slate-900/40">
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-white truncate">{t.name}</p>
                                        <p className="text-xs text-slate-500 truncate">
                                            {t.fileName} · {t.placeholders.length} Platzhalter · erstellt von {t.createdBy}
                                        </p>
                                    </div>
                                    <a
                                        href={`/api/doc-generator/templates/${t.id}?file=1`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        <Button variant="ghost" size="icon" title="Herunterladen">
                                            <Download className="w-4 h-4" />
                                        </Button>
                                    </a>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => handleDelete(t.id, t.name)}
                                        disabled={deletingId === t.id}
                                        title="Löschen"
                                    >
                                        {deletingId === t.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            ))}
        </div>
    );
}
```

- [ ] **Step 2: Commit**

```bash
cd Nexus-App
git add features/doc-generator/components/admin/template-list.tsx
git commit -m "feat(doc-generator): add template list component"
```

---

## Task 15: Admin page composition component

**Files:**
- Create: `Nexus-App/features/doc-generator/components/admin/doc-generator-admin.tsx`

- [ ] **Step 1: Write the composition**

```typescript
"use client";

import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { TemplateList } from "./template-list";
import { TemplateUploadDialog } from "./template-upload-dialog";
import type { DocTemplate } from "../../lib/types";

export function DocGeneratorAdmin() {
    const [templates, setTemplates] = useState<DocTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch("/api/doc-generator/templates");
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error ?? "Fehler beim Laden");
                return;
            }
            setTemplates(await res.json());
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : "Netzwerkfehler");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    return (
        <div className="min-h-screen bg-[#020617] text-white">
            <header className="border-b border-slate-800 bg-slate-950/50">
                <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-3">
                    <Link href="/doc-generator">
                        <Button variant="ghost" size="icon"><ArrowLeft className="w-5 h-5" /></Button>
                    </Link>
                    <div className="flex-1">
                        <h1 className="text-xl font-bold">Vorlagen-Verwaltung</h1>
                        <p className="text-xs text-slate-500">BRD- und SVD-Vorlagen mit Platzhaltern hochladen</p>
                    </div>
                    <TemplateUploadDialog onCreated={(t) => setTemplates((prev) => [...prev, t])} />
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-6 py-6">
                {loading ? (
                    <div className="flex items-center justify-center py-16 text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin mr-2" />
                        Lade Vorlagen...
                    </div>
                ) : error ? (
                    <div className="p-4 rounded bg-red-500/10 border border-red-500/30 text-red-400">
                        {error}
                    </div>
                ) : (
                    <TemplateList
                        templates={templates}
                        onDeleted={(id) => setTemplates((prev) => prev.filter((t) => t.id !== id))}
                    />
                )}
            </main>
        </div>
    );
}
```

- [ ] **Step 2: Commit**

```bash
cd Nexus-App
git add features/doc-generator/components/admin/doc-generator-admin.tsx
git commit -m "feat(doc-generator): add admin page composition component"
```

---

## Task 16: Admin Next.js page with server-side admin guard

**Files:**
- Create: `Nexus-App/app/[locale]/doc-generator/admin/templates/page.tsx`

- [ ] **Step 1: Write the page**

```typescript
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { DocGeneratorAdmin } from "@/features/doc-generator/components/admin/doc-generator-admin";

export const metadata: Metadata = {
    title: "Doc Generator – Vorlagen",
};

export default async function DocGeneratorAdminPage() {
    const session = await auth();
    if (!session?.user?.email) {
        redirect("/api/auth/signin");
    }
    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") {
        redirect("/doc-generator");
    }
    return <DocGeneratorAdmin />;
}
```

- [ ] **Step 2: Manual verification — browser round-trip**

```bash
cd Nexus-App
npm run dev
```

1. Sign in as admin (test account: `test@rsm-nexus.dev` / `NexusTest2026!`, or with `SKIP_AUTH=true`).
2. Navigate to `http://localhost:3000/doc-generator/admin/templates`.
3. Verify page loads with "Keine BRD/SVD-Vorlagen" empty states.
4. Click "Vorlage hochladen".
5. Upload a test `.docx` with known placeholders (e.g., containing `{project_name}`, `{executive_summary}`, `{#requirements}{id}{/requirements}`).
6. Wait for placeholder detection — editor should appear with detected keys.
7. Fill in labels/types/descriptions, set `requirements` to type "table" and add columns.
8. Click "Speichern".
9. Dialog closes, template appears in the list.
10. Click the Download icon — verify `.docx` downloads.
11. Click Delete — confirm — template disappears.

All browser interactions must succeed. If any step fails: fix the issue, re-run, do not skip.

Also verify non-admin block:

1. Sign in as a non-admin user (or change the test-account role temporarily).
2. Navigate to `/doc-generator/admin/templates` → should redirect to `/doc-generator`.

- [ ] **Step 3: Commit**

```bash
cd Nexus-App
git add app/[locale]/doc-generator/admin/templates/page.tsx
git commit -m "feat(doc-generator): add admin templates page with role guard"
```

---

## Task 17: Surface admin link on main doc-generator page

**Files:**
- Modify: `Nexus-App/features/doc-generator/components/doc-generator-dashboard.tsx`

**Purpose:** Admins get a subtle link to `/doc-generator/admin/templates` from the main page. Non-admins don't see it. Uses a session fetch — the page is already a client component.

- [ ] **Step 1: Add a session hook call and render the link conditionally**

At the top of `doc-generator-dashboard.tsx`, add the useSession import and state:

```typescript
// Add to existing imports in Nexus-App/features/doc-generator/components/doc-generator-dashboard.tsx

import { Settings } from "lucide-react";
```

Inside the `DocGeneratorDashboard` function, after the existing state declarations (near line 62 where `sidebarWidth` is declared), add:

```typescript
const [isAdmin, setIsAdmin] = useState(false);

useEffect(() => {
    fetch("/api/auth/session")
        .then((r) => r.json())
        .then((s) => {
            // Role is not in session by default — check via workspace endpoint
            if (!s?.user?.email) return;
            fetch("/api/workspace/users/me")
                .then((r) => r.ok ? r.json() : null)
                .then((u) => { if (u?.role === "admin") setIsAdmin(true); })
                .catch(() => { /* ignore */ });
        })
        .catch(() => { /* ignore */ });
}, []);
```

Then, in the sidebar header next to the existing "Doc Generator" heading (around line 237), add the admin link:

```tsx
{/* Replace the existing header <div> containing the h1 + p with: */}
<div className="flex items-center gap-3 mb-4">
    <Link href="/">
        <Button variant="ghost" size="icon" className="-ml-2 text-slate-400 hover:text-white">
            <ArrowLeft className="w-5 h-5" />
        </Button>
    </Link>
    <div className="flex-1">
        <h1 className="font-bold text-lg">Doc Generator</h1>
        <p className="text-xs text-slate-500">BRD & SVD per KI erstellen</p>
    </div>
    {isAdmin && (
        <Link href="/doc-generator/admin/templates">
            <Button variant="ghost" size="icon" title="Vorlagen verwalten" className="text-slate-400 hover:text-white">
                <Settings className="w-4 h-4" />
            </Button>
        </Link>
    )}
</div>
```

- [ ] **Step 2: Check if `/api/workspace/users/me` exists; if not, create a minimal version**

```bash
cd Nexus-App
ls app/api/workspace/users/me/route.ts 2>/dev/null || echo "missing"
```

If the file is missing, create `Nexus-App/app/api/workspace/users/me/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ id: user.id, email: user.email, role: user.role });
}
```

- [ ] **Step 3: Manual verification**

With dev server running: sign in as admin → navigate to `/doc-generator` → verify the settings-gear icon appears next to the header → click it → lands on admin page.

Sign in as non-admin → gear icon hidden.

- [ ] **Step 4: Commit**

```bash
cd Nexus-App
git add features/doc-generator/components/doc-generator-dashboard.tsx
git add app/api/workspace/users/me/route.ts 2>/dev/null || true
git commit -m "feat(doc-generator): surface admin link for admin users"
```

---

## Task 18: End-to-end manual verification & initial seed

**Files:** (no source changes — verification + content seed only)

- [ ] **Step 1: Full happy-path walkthrough**

```bash
cd Nexus-App
npm run dev
```

1. Sign in as admin.
2. Navigate to `/doc-generator`.
3. Verify gear icon appears in the sidebar header.
4. Click gear → lands on `/doc-generator/admin/templates`.
5. Upload BRD starter template. Suggested content (create in Word):
   - Title: "Business Requirements Document — {project_name}"
   - Sections with placeholders: `{executive_summary}`, `{scope}`, `{current_state}`, `{future_state}`
   - A requirements table with `{#requirements}` / `{/requirements}` loop containing columns `{id}` / `{title}` / `{priority}`
6. Confirm detected placeholders are: `current_state`, `executive_summary`, `future_state`, `id`, `priority`, `project_name`, `requirements`, `scope`, `title` (alphabetically sorted).
7. Annotate each: set type, label, description. Set `requirements` → type `table` with columns `id`, `title`, `priority`.
8. Save. Verify appears in the list under "Business Requirements Documents" with `{n} Platzhalter`.
9. Repeat with an SVD starter template.
10. Delete one template — verify removal.
11. Re-create it — verify round-trip.

- [ ] **Step 2: TypeScript + lint check**

```bash
cd Nexus-App
npx tsc --noEmit
npm run lint
```

Expected: no new errors in any file created or modified by this plan. Pre-existing errors elsewhere are OK — do not fix them in this plan.

- [ ] **Step 3: Final parser test re-run**

```bash
cd Nexus-App
npx tsx scripts/test-template-parser.mjs
```

Expected: all 5 tests pass.

- [ ] **Step 4: Run the dev build**

```bash
cd Nexus-App
npm run build
```

Expected: build succeeds. If it fails with errors in files this plan touched, fix them.

- [ ] **Step 5: Final commit — seed documentation note**

```bash
# No files to add — this is a terminal verification step.
# If you made small fixes during verification, commit them now:
cd Nexus-App
git status
# If there are changes: git add <files> && git commit -m "fix(doc-generator): M1 verification fixes"
```

- [ ] **Step 6: Push branch**

```bash
cd Nexus-App
git push -u origin improve/doc-generator-canvas
```

- [ ] **Step 7: Mark M1 complete**

M1 produces: working admin-managed template library (upload, list, edit placeholders, download, delete) for BRD + SVD, with pre-built tables for M2–M5 sessions. Ready for M2 to build the session scaffold on top.

Next plan to write: `docs/superpowers/plans/YYYY-MM-DD-doc-generator-m2-session-scaffold.md`.
