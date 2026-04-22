# Leads Tile — Milestone 1 (Base CRM) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Leads tile's "Base CRM" slice end-to-end: DB schema, API, list view, detail page with Übersicht/Notizen/Historie tabs, primary-contact inline, stage-change logic, tile access. No enrichment, no deep research, no Kanban, no contacts-tab (M2–M5 handle those).

**Architecture:** Next.js 15 App Router. Feature lives in `features/leads/` (components + lib). Four new DB tables (`Leads`, `LeadContacts`, `LeadResearchReports`, `LeadStageHistory`) created in a single migration. API under `/api/leads/*`, server-side tile registry + client-side `ALL_TILES` updated, i18n entries in de/en.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Radix UI primitives, next-intl, Azure SQL via `mssql`, NextAuth v5, `react-markdown` + `remark-gfm`, Lucide icons.

**Verification Model:** No automated test suite for API/UI in this repo (CLAUDE.md §Konventionen). Verification happens via `npm run dev` + manual browser checks (SKIP_AUTH=true) and `test-login.mjs` Playwright screenshots. Vitest exists for pure-unit helpers only; I use it **only** for the access-helper logic where a regression would be hard to spot manually.

**Spec:** [docs/superpowers/specs/2026-04-22-leads-tile-design.md](../specs/2026-04-22-leads-tile-design.md)

---

## Spec → Plan Adjustments

Two corrections against the spec after reading the codebase:

1. **`*_user_id` fields are `INT FK → WorkspaceUsers(id)`** (not `NVARCHAR(128)`). Every existing user-scoped table (`AlFactorySessions`, `WorkspaceTilePermissions`, etc.) uses `INT`. The spec's `NVARCHAR(128)` idea was based on raw Entra UPNs — but the app maps those to internal INT user IDs on login. Plan uses INT consistently.
2. **Migration number is `027_leads.sql`** (not `026`). Three `026_*.sql` already exist from parallel branches.

These corrections are load-bearing; spec is otherwise unchanged.

---

## File Structure

**Created (new):**

| Path | Responsibility |
|---|---|
| `shared/lib/db/migrations/027_leads.sql` | DB schema: 4 tables + indexes + tile-permission backfill for admins |
| `features/leads/lib/types.ts` | Shared TypeScript types (Lead, LeadContact, StageHistoryEntry, etc.) |
| `features/leads/lib/stages.ts` | Stage constants (labels, colors, close-reasons) — single source of truth |
| `features/leads/lib/access.ts` | `canSeeLead`, `canEditLead` helpers |
| `features/leads/lib/queries.ts` | All DB access for Leads (list/get/create/update/delete/stage-change/contacts) |
| `features/leads/lib/queries.test.ts` | Vitest unit test for `canSeeLead`/`canEditLead` (pure logic, no DB) |
| `features/leads/components/stage-badge.tsx` | Stage-number + label + color chip (shared) |
| `features/leads/components/leads-dashboard.tsx` | Client component for `/leads` list view + filters + NewLeadModal mount |
| `features/leads/components/new-lead-modal.tsx` | Radix Dialog for creating a lead |
| `features/leads/components/lead-detail.tsx` | Client component for `/leads/[id]` detail page + tabs |
| `features/leads/components/overview-tab.tsx` | Tab 1: inline-edit fields + primary contact inline form |
| `features/leads/components/notes-tab.tsx` | Tab 3: markdown editor with debounced auto-save |
| `features/leads/components/history-tab.tsx` | Tab 5: read-only stage audit list |
| `features/leads/components/stage-change-dialog.tsx` | Stage-change popover/dialog with close_reason picker |
| `app/[locale]/leads/page.tsx` | Server component; auth check; renders `<LeadsDashboard />` |
| `app/[locale]/leads/[id]/page.tsx` | Server component; loads lead; renders `<LeadDetail />` |
| `app/api/leads/route.ts` | GET list, POST create |
| `app/api/leads/[id]/route.ts` | GET detail, PATCH update, DELETE |
| `app/api/leads/[id]/stage/route.ts` | POST stage change |

**Modified:**

| Path | Change |
|---|---|
| `features/landing/components/landing-page.tsx` | Add `leads` entry in `ALL_TILES`; register `lime` color in `GRADIENTS`/`TEXT_COLORS` maps |
| `shared/lib/tiles/tile-registry.ts` | Add `{key: "leads", label, description}` to `TILES` |
| `shared/lib/auth/tile-access.ts` | Add `"/api/leads": "leads"` to `ROUTE_TILE_MAP` (doc consistency; not load-bearing since routes call `requireTileAccess` directly) |
| `messages/de.json` | Add `Tiles.leads.*` + full `Leads.*` namespace |
| `messages/en.json` | Same in English |

---

## Task 1: DB migration `027_leads.sql`

**Files:**
- Create: `shared/lib/db/migrations/027_leads.sql`

- [ ] **Step 1: Create the migration file**

```sql
-- =============================================
-- 027: Leads Tile — Base schema (M1)
-- 4 tables for sales lead tracking: Leads, LeadContacts,
-- LeadResearchReports, LeadStageHistory. Seeds tile-permission
-- row for existing admin users (non-admins opt-in via admin UI).
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('Leads') AND type = 'U')
BEGIN
    CREATE TABLE Leads (
        id              UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        company_name    NVARCHAR(200)    NOT NULL,
        website         NVARCHAR(400)    NULL,
        industry        NVARCHAR(120)    NULL,
        employee_range  NVARCHAR(40)     NULL,
        country         NVARCHAR(80)     NULL,
        hq_city         NVARCHAR(120)    NULL,
        stage           TINYINT          NOT NULL DEFAULT 0,
        close_reason    NVARCHAR(40)     NULL,
        owner_user_id   INT              NOT NULL,
        is_private      BIT              NOT NULL DEFAULT 0,
        notes_md        NVARCHAR(MAX)    NULL,
        enrichment_json NVARCHAR(MAX)    NULL,
        enriched_at     DATETIME2        NULL,
        created_by      INT              NOT NULL,
        created_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        updated_at      DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_Leads_Owner FOREIGN KEY (owner_user_id) REFERENCES WorkspaceUsers(id),
        CONSTRAINT FK_Leads_Creator FOREIGN KEY (created_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_Leads_Stage CHECK (stage BETWEEN 0 AND 9),
        CONSTRAINT CK_Leads_CloseReason CHECK (
            close_reason IS NULL
            OR (stage = 9 AND close_reason IN ('Lost','Withdrawn','NoDecision'))
        )
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Leads_Stage' AND object_id = OBJECT_ID('Leads'))
    CREATE INDEX IX_Leads_Stage ON Leads(stage);
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Leads_Owner' AND object_id = OBJECT_ID('Leads'))
    CREATE INDEX IX_Leads_Owner ON Leads(owner_user_id);
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_Leads_Updated' AND object_id = OBJECT_ID('Leads'))
    CREATE INDEX IX_Leads_Updated ON Leads(updated_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('LeadContacts') AND type = 'U')
BEGIN
    CREATE TABLE LeadContacts (
        id          UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        lead_id     UNIQUEIDENTIFIER NOT NULL,
        name        NVARCHAR(200)    NOT NULL,
        role        NVARCHAR(120)    NULL,
        email       NVARCHAR(200)    NULL,
        phone       NVARCHAR(60)     NULL,
        linkedin    NVARCHAR(400)    NULL,
        is_primary  BIT              NOT NULL DEFAULT 0,
        note        NVARCHAR(1000)   NULL,
        created_at  DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        updated_at  DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_LeadContacts_Lead FOREIGN KEY (lead_id) REFERENCES Leads(id) ON DELETE CASCADE
    );
END
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_LeadContacts_Lead' AND object_id = OBJECT_ID('LeadContacts'))
    CREATE INDEX IX_LeadContacts_Lead ON LeadContacts(lead_id);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('LeadResearchReports') AND type = 'U')
BEGIN
    CREATE TABLE LeadResearchReports (
        id              UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        lead_id         UNIQUEIDENTIFIER NOT NULL,
        structured_json NVARCHAR(MAX)    NULL,
        narrative_md    NVARCHAR(MAX)    NULL,
        flow_run_id     NVARCHAR(128)    NULL,
        model           NVARCHAR(80)     NULL,
        status          NVARCHAR(20)     NOT NULL,
        error_message   NVARCHAR(MAX)    NULL,
        generated_by    INT              NOT NULL,
        generated_at    DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_LeadResearchReports_Lead FOREIGN KEY (lead_id) REFERENCES Leads(id) ON DELETE CASCADE,
        CONSTRAINT FK_LeadResearchReports_User FOREIGN KEY (generated_by) REFERENCES WorkspaceUsers(id),
        CONSTRAINT CK_LeadResearchReports_Status CHECK (status IN ('queued','running','done','failed'))
    );
END
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_LeadResearchReports_Lead' AND object_id = OBJECT_ID('LeadResearchReports'))
    CREATE INDEX IX_LeadResearchReports_Lead ON LeadResearchReports(lead_id, generated_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('LeadStageHistory') AND type = 'U')
BEGIN
    CREATE TABLE LeadStageHistory (
        id            UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        lead_id       UNIQUEIDENTIFIER NOT NULL,
        from_stage    TINYINT          NULL,
        to_stage      TINYINT          NOT NULL,
        close_reason  NVARCHAR(40)     NULL,
        changed_by    INT              NOT NULL,
        changed_at    DATETIME2        NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_LeadStageHistory_Lead FOREIGN KEY (lead_id) REFERENCES Leads(id) ON DELETE CASCADE,
        CONSTRAINT FK_LeadStageHistory_User FOREIGN KEY (changed_by) REFERENCES WorkspaceUsers(id)
    );
END
GO
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_LeadStageHistory_Lead' AND object_id = OBJECT_ID('LeadStageHistory'))
    CREATE INDEX IX_LeadStageHistory_Lead ON LeadStageHistory(lead_id, changed_at DESC);
GO

-- Seed tile permission for all existing admins (non-admins opt-in via admin UI)
IF EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('WorkspaceTilePermissions') AND type = 'U')
BEGIN
    INSERT INTO WorkspaceTilePermissions (user_id, tile_key, is_enabled, is_visible)
    SELECT u.id, 'leads', 1, 1
    FROM WorkspaceUsers u
    WHERE u.role = 'admin'
      AND NOT EXISTS (
          SELECT 1 FROM WorkspaceTilePermissions p
          WHERE p.user_id = u.id AND p.tile_key = 'leads'
      );
END
GO
```

- [ ] **Step 2: Dry-run migration locally**

Run:
```bash
cd Nexus-App && npm run migrate:dry
```
Expected output: `027_leads.sql` appears in "would execute" list, no syntax errors.

- [ ] **Step 3: Run migration locally**

Run:
```bash
cd Nexus-App && npm run migrate
```
Expected: `Applied: 027_leads.sql`. Subsequent runs say `Skipped (already applied): 027_leads.sql`.

- [ ] **Step 4: Spot-check schema**

Connect to local DB via Azure Data Studio or `sqlcmd` and verify `SELECT TOP 0 * FROM Leads;` returns all columns.

- [ ] **Step 5: Commit**

```bash
git add shared/lib/db/migrations/027_leads.sql
git commit -m "feat(leads): add 027 migration with 4 tables + admin seed"
```

---

## Task 2: Shared types + stage constants

**Files:**
- Create: `features/leads/lib/types.ts`
- Create: `features/leads/lib/stages.ts`

- [ ] **Step 1: Write `stages.ts`**

```ts
export const STAGES = [
    { num: 0, key: "tbd",           label_de: "TBD",             label_en: "TBD",             color: "slate" },
    { num: 1, key: "get_in_contact",label_de: "Kontakt aufnehmen",label_en: "Get in Contact",  color: "sky" },
    { num: 2, key: "rfp",           label_de: "RFP",             label_en: "RFP",             color: "cyan" },
    { num: 3, key: "discovery",     label_de: "Discovery",       label_en: "Discovery",       color: "teal" },
    { num: 4, key: "demo",          label_de: "Demo",            label_en: "Demo",            color: "indigo" },
    { num: 5, key: "proposal",      label_de: "Angebot",         label_en: "Proposal",        color: "violet" },
    { num: 6, key: "contracts",     label_de: "Vertrag",         label_en: "Contracts",       color: "fuchsia" },
    { num: 7, key: "won",           label_de: "Gewonnen",        label_en: "Won",             color: "emerald" },
    { num: 8, key: "hold",          label_de: "Hold",            label_en: "Hold",            color: "amber" },
    { num: 9, key: "closed",        label_de: "Closed",          label_en: "Closed",          color: "rose" },
] as const;

export type StageNum = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export const CLOSE_REASONS = ["Lost", "Withdrawn", "NoDecision"] as const;
export type CloseReason = typeof CLOSE_REASONS[number];

export function stageByNum(n: number) {
    return STAGES.find(s => s.num === n) ?? STAGES[0];
}
```

- [ ] **Step 2: Write `types.ts`**

```ts
import type { StageNum, CloseReason } from "./stages";

export type Lead = {
    id: string;
    company_name: string;
    website: string | null;
    industry: string | null;
    employee_range: string | null;
    country: string | null;
    hq_city: string | null;
    stage: StageNum;
    close_reason: CloseReason | null;
    owner_user_id: number;
    is_private: boolean;
    notes_md: string | null;
    enrichment_json: string | null;  // raw JSON string; callers parse as needed
    enriched_at: string | null;
    created_by: number;
    created_at: string;
    updated_at: string;
};

export type LeadContact = {
    id: string;
    lead_id: string;
    name: string;
    role: string | null;
    email: string | null;
    phone: string | null;
    linkedin: string | null;
    is_primary: boolean;
    note: string | null;
    created_at: string;
    updated_at: string;
};

export type LeadStageHistoryEntry = {
    id: string;
    lead_id: string;
    from_stage: StageNum | null;
    to_stage: StageNum;
    close_reason: CloseReason | null;
    changed_by: number;
    changed_by_name?: string;
    changed_at: string;
};

export type LeadListItem = Lead & {
    owner_name: string;
    primary_contact_name: string | null;
};

export type LeadDetail = Lead & {
    owner_name: string;
    contacts: LeadContact[];
    stage_history: LeadStageHistoryEntry[];
};

export type UserContext = { id: number; email: string; role: "admin" | "employee" };
```

- [ ] **Step 3: Commit**

```bash
git add features/leads/lib/stages.ts features/leads/lib/types.ts
git commit -m "feat(leads): add stage constants + TypeScript types"
```

---

## Task 3: Access helpers + unit test

**Files:**
- Create: `features/leads/lib/access.ts`
- Create: `features/leads/lib/access.test.ts`

- [ ] **Step 1: Write `access.ts`**

```ts
import type { Lead, UserContext } from "./types";

export function canSeeLead(lead: Pick<Lead, "owner_user_id" | "is_private">, user: UserContext): boolean {
    if (user.role === "admin") return true;
    if (!lead.is_private) return true;
    return lead.owner_user_id === user.id;
}

export function canEditLead(lead: Pick<Lead, "owner_user_id">, user: UserContext): boolean {
    if (user.role === "admin") return true;
    return lead.owner_user_id === user.id;
}

export function canDeleteLead(lead: Pick<Lead, "owner_user_id">, user: UserContext): boolean {
    return canEditLead(lead, user);
}
```

- [ ] **Step 2: Write `access.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { canSeeLead, canEditLead } from "./access";

const admin = { id: 1, email: "a@x", role: "admin" as const };
const ownerBob = { id: 2, email: "bob@x", role: "employee" as const };
const otherAlice = { id: 3, email: "alice@x", role: "employee" as const };

describe("canSeeLead", () => {
    it("admins see private leads", () => {
        expect(canSeeLead({ owner_user_id: 99, is_private: true }, admin)).toBe(true);
    });
    it("employees see non-private leads regardless of owner", () => {
        expect(canSeeLead({ owner_user_id: 99, is_private: false }, ownerBob)).toBe(true);
    });
    it("employees do NOT see others' private leads", () => {
        expect(canSeeLead({ owner_user_id: 99, is_private: true }, otherAlice)).toBe(false);
    });
    it("employees see their own private leads", () => {
        expect(canSeeLead({ owner_user_id: 2, is_private: true }, ownerBob)).toBe(true);
    });
});

describe("canEditLead", () => {
    it("admins edit everything", () => {
        expect(canEditLead({ owner_user_id: 99 }, admin)).toBe(true);
    });
    it("owners edit their own", () => {
        expect(canEditLead({ owner_user_id: 2 }, ownerBob)).toBe(true);
    });
    it("non-owners cannot edit", () => {
        expect(canEditLead({ owner_user_id: 99 }, otherAlice)).toBe(false);
    });
});
```

- [ ] **Step 3: Run the tests**

```bash
cd Nexus-App && npx vitest run features/leads/lib/access.test.ts
```
Expected: 7 passed.

- [ ] **Step 4: Commit**

```bash
git add features/leads/lib/access.ts features/leads/lib/access.test.ts
git commit -m "feat(leads): add access helpers + unit tests"
```

---

## Task 4: DB query helpers

**Files:**
- Create: `features/leads/lib/queries.ts`

- [ ] **Step 1: Write `queries.ts`**

This is the full DB-access layer for M1. Uses the existing `getPool()` pattern. All JSON columns handled via `parseJson()` helper from `@/shared/lib/db/json`.

```ts
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type {
    Lead, LeadDetail, LeadListItem, LeadContact,
    LeadStageHistoryEntry, UserContext
} from "./types";
import type { StageNum, CloseReason } from "./stages";
import { canSeeLead, canEditLead } from "./access";

function rowToLead(r: any): Lead {
    return {
        id: r.id,
        company_name: r.company_name,
        website: r.website,
        industry: r.industry,
        employee_range: r.employee_range,
        country: r.country,
        hq_city: r.hq_city,
        stage: r.stage as StageNum,
        close_reason: r.close_reason as CloseReason | null,
        owner_user_id: r.owner_user_id,
        is_private: !!r.is_private,
        notes_md: r.notes_md,
        enrichment_json: r.enrichment_json,
        enriched_at: r.enriched_at?.toISOString?.() ?? r.enriched_at,
        created_by: r.created_by,
        created_at: r.created_at?.toISOString?.() ?? r.created_at,
        updated_at: r.updated_at?.toISOString?.() ?? r.updated_at,
    };
}

export type ListFilter = {
    stage?: StageNum;
    ownerUserId?: number | "me";
    q?: string;
};

export async function listLeads(user: UserContext, filter: ListFilter): Promise<LeadListItem[]> {
    const pool = await getPool();
    const req = pool.request();

    const where: string[] = [];

    // Privacy gate: non-admins see non-private OR owned
    if (user.role !== "admin") {
        where.push("(l.is_private = 0 OR l.owner_user_id = @selfId)");
        req.input("selfId", sql.Int, user.id);
    }

    if (filter.stage !== undefined) {
        where.push("l.stage = @stage");
        req.input("stage", sql.TinyInt, filter.stage);
    }
    if (filter.ownerUserId !== undefined) {
        const id = filter.ownerUserId === "me" ? user.id : filter.ownerUserId;
        where.push("l.owner_user_id = @ownerId");
        req.input("ownerId", sql.Int, id);
    }
    if (filter.q) {
        where.push("(l.company_name LIKE @q OR l.notes_md LIKE @q)");
        req.input("q", sql.NVarChar, `%${filter.q}%`);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const result = await req.query(`
        SELECT l.*, u.name AS owner_name,
               (SELECT TOP 1 c.name FROM LeadContacts c WHERE c.lead_id = l.id AND c.is_primary = 1) AS primary_contact_name
        FROM Leads l
        JOIN WorkspaceUsers u ON u.id = l.owner_user_id
        ${whereSql}
        ORDER BY l.updated_at DESC
    `);

    return result.recordset.map(r => ({
        ...rowToLead(r),
        owner_name: r.owner_name,
        primary_contact_name: r.primary_contact_name ?? null,
    }));
}

export async function getLeadById(id: string, user: UserContext): Promise<LeadDetail | null> {
    const pool = await getPool();
    const leadRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`
            SELECT l.*, u.name AS owner_name
            FROM Leads l
            JOIN WorkspaceUsers u ON u.id = l.owner_user_id
            WHERE l.id = @id
        `);
    if (leadRes.recordset.length === 0) return null;
    const row = leadRes.recordset[0];
    const lead = rowToLead(row);
    if (!canSeeLead(lead, user)) return null;

    const contactsRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`SELECT * FROM LeadContacts WHERE lead_id = @id ORDER BY is_primary DESC, created_at ASC`);

    const historyRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`
            SELECT h.*, u.name AS changed_by_name
            FROM LeadStageHistory h
            LEFT JOIN WorkspaceUsers u ON u.id = h.changed_by
            WHERE h.lead_id = @id
            ORDER BY h.changed_at DESC
        `);

    return {
        ...lead,
        owner_name: row.owner_name,
        contacts: contactsRes.recordset.map(c => ({ ...c, is_primary: !!c.is_primary })) as LeadContact[],
        stage_history: historyRes.recordset as LeadStageHistoryEntry[],
    };
}

export type CreateLeadInput = {
    company_name: string;
    website?: string | null;
    industry?: string | null;
    owner_user_id?: number;
    is_private?: boolean;
    primary_contact?: { name: string; role?: string | null; email?: string | null; phone?: string | null };
};

export async function createLead(input: CreateLeadInput, user: UserContext): Promise<Lead> {
    const pool = await getPool();
    const tx = pool.transaction();
    await tx.begin();
    try {
        const ownerId = input.owner_user_id ?? user.id;
        const leadRes = await tx.request()
            .input("company_name", sql.NVarChar, input.company_name)
            .input("website", sql.NVarChar, input.website ?? null)
            .input("industry", sql.NVarChar, input.industry ?? null)
            .input("owner_user_id", sql.Int, ownerId)
            .input("is_private", sql.Bit, input.is_private ? 1 : 0)
            .input("created_by", sql.Int, user.id)
            .query(`
                INSERT INTO Leads (company_name, website, industry, owner_user_id, is_private, created_by)
                OUTPUT INSERTED.*
                VALUES (@company_name, @website, @industry, @owner_user_id, @is_private, @created_by)
            `);
        const row = leadRes.recordset[0];

        // Stage history: NULL -> 0
        await tx.request()
            .input("lead_id", sql.UniqueIdentifier, row.id)
            .input("to_stage", sql.TinyInt, 0)
            .input("changed_by", sql.Int, user.id)
            .query(`
                INSERT INTO LeadStageHistory (lead_id, from_stage, to_stage, changed_by)
                VALUES (@lead_id, NULL, @to_stage, @changed_by)
            `);

        // Optional primary contact
        if (input.primary_contact?.name) {
            await tx.request()
                .input("lead_id", sql.UniqueIdentifier, row.id)
                .input("name", sql.NVarChar, input.primary_contact.name)
                .input("role", sql.NVarChar, input.primary_contact.role ?? null)
                .input("email", sql.NVarChar, input.primary_contact.email ?? null)
                .input("phone", sql.NVarChar, input.primary_contact.phone ?? null)
                .query(`
                    INSERT INTO LeadContacts (lead_id, name, role, email, phone, is_primary)
                    VALUES (@lead_id, @name, @role, @email, @phone, 1)
                `);
        }

        await tx.commit();
        return rowToLead(row);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export type UpdateLeadInput = Partial<Pick<Lead,
    "company_name" | "website" | "industry" | "employee_range" | "country" | "hq_city" |
    "is_private" | "notes_md" | "owner_user_id"
>>;

export async function updateLead(id: string, input: UpdateLeadInput, user: UserContext): Promise<Lead | null> {
    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT * FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return null;
    const existing = rowToLead(existingRes.recordset[0]);
    if (!canEditLead(existing, user)) throw new Error("FORBIDDEN");

    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const req = pool.request().input("id", sql.UniqueIdentifier, id);
    const addField = <T>(k: keyof UpdateLeadInput, type: any, val: T | undefined) => {
        if (val === undefined) return;
        sets.push(`${k} = @${k}`);
        req.input(k as string, type, val ?? null);
    };
    addField("company_name", sql.NVarChar, input.company_name);
    addField("website", sql.NVarChar, input.website);
    addField("industry", sql.NVarChar, input.industry);
    addField("employee_range", sql.NVarChar, input.employee_range);
    addField("country", sql.NVarChar, input.country);
    addField("hq_city", sql.NVarChar, input.hq_city);
    if (input.notes_md !== undefined) { sets.push("notes_md = @notes_md"); req.input("notes_md", sql.NVarChar, input.notes_md); }
    if (input.is_private !== undefined) { sets.push("is_private = @is_private"); req.input("is_private", sql.Bit, input.is_private ? 1 : 0); }
    if (input.owner_user_id !== undefined && (user.role === "admin" || existing.owner_user_id === user.id)) {
        sets.push("owner_user_id = @owner_user_id"); req.input("owner_user_id", sql.Int, input.owner_user_id);
    }

    const res = await req.query(`UPDATE Leads SET ${sets.join(", ")} OUTPUT INSERTED.* WHERE id = @id`);
    return rowToLead(res.recordset[0]);
}

export async function deleteLead(id: string, user: UserContext): Promise<boolean> {
    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT owner_user_id FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return false;
    if (!canEditLead({ owner_user_id: existingRes.recordset[0].owner_user_id }, user)) throw new Error("FORBIDDEN");
    await pool.request().input("id", sql.UniqueIdentifier, id).query("DELETE FROM Leads WHERE id = @id");
    return true;
}

export async function changeStage(
    id: string,
    toStage: StageNum,
    closeReason: CloseReason | null,
    user: UserContext
): Promise<Lead | null> {
    if (toStage === 9 && closeReason !== null && !["Lost", "Withdrawn", "NoDecision"].includes(closeReason)) {
        throw new Error("INVALID_CLOSE_REASON");
    }
    if (toStage !== 9 && closeReason !== null) {
        throw new Error("CLOSE_REASON_NOT_ALLOWED");
    }

    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query("SELECT * FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return null;
    const existing = rowToLead(existingRes.recordset[0]);
    if (!canEditLead(existing, user)) throw new Error("FORBIDDEN");
    if (existing.stage === toStage && existing.close_reason === closeReason) return existing;

    const tx = pool.transaction();
    await tx.begin();
    try {
        const updateRes = await tx.request()
            .input("id", sql.UniqueIdentifier, id)
            .input("stage", sql.TinyInt, toStage)
            .input("close_reason", sql.NVarChar, toStage === 9 ? closeReason : null)
            .query(`
                UPDATE Leads
                SET stage = @stage, close_reason = @close_reason, updated_at = GETUTCDATE()
                OUTPUT INSERTED.*
                WHERE id = @id
            `);
        await tx.request()
            .input("lead_id", sql.UniqueIdentifier, id)
            .input("from_stage", sql.TinyInt, existing.stage)
            .input("to_stage", sql.TinyInt, toStage)
            .input("close_reason", sql.NVarChar, toStage === 9 ? closeReason : null)
            .input("changed_by", sql.Int, user.id)
            .query(`
                INSERT INTO LeadStageHistory (lead_id, from_stage, to_stage, close_reason, changed_by)
                VALUES (@lead_id, @from_stage, @to_stage, @close_reason, @changed_by)
            `);
        await tx.commit();
        return rowToLead(updateRes.recordset[0]);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

export async function upsertPrimaryContact(
    leadId: string,
    input: { name: string; role?: string | null; email?: string | null; phone?: string | null },
    user: UserContext
): Promise<LeadContact> {
    const pool = await getPool();
    const existingLeadRes = await pool.request()
        .input("id", sql.UniqueIdentifier, leadId)
        .query("SELECT owner_user_id FROM Leads WHERE id = @id");
    if (existingLeadRes.recordset.length === 0) throw new Error("NOT_FOUND");
    if (!canEditLead({ owner_user_id: existingLeadRes.recordset[0].owner_user_id }, user)) throw new Error("FORBIDDEN");

    const existingRes = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .query("SELECT TOP 1 * FROM LeadContacts WHERE lead_id = @lead_id AND is_primary = 1");

    if (existingRes.recordset.length > 0) {
        const existing = existingRes.recordset[0];
        const res = await pool.request()
            .input("id", sql.UniqueIdentifier, existing.id)
            .input("name", sql.NVarChar, input.name)
            .input("role", sql.NVarChar, input.role ?? null)
            .input("email", sql.NVarChar, input.email ?? null)
            .input("phone", sql.NVarChar, input.phone ?? null)
            .query(`
                UPDATE LeadContacts
                SET name = @name, role = @role, email = @email, phone = @phone, updated_at = GETUTCDATE()
                OUTPUT INSERTED.*
                WHERE id = @id
            `);
        const row = res.recordset[0];
        return { ...row, is_primary: !!row.is_primary } as LeadContact;
    }
    const res = await pool.request()
        .input("lead_id", sql.UniqueIdentifier, leadId)
        .input("name", sql.NVarChar, input.name)
        .input("role", sql.NVarChar, input.role ?? null)
        .input("email", sql.NVarChar, input.email ?? null)
        .input("phone", sql.NVarChar, input.phone ?? null)
        .query(`
            INSERT INTO LeadContacts (lead_id, name, role, email, phone, is_primary)
            OUTPUT INSERTED.*
            VALUES (@lead_id, @name, @role, @email, @phone, 1)
        `);
    const row = res.recordset[0];
    return { ...row, is_primary: !!row.is_primary } as LeadContact;
}
```

- [ ] **Step 2: Type-check**

```bash
cd Nexus-App && npx tsc --noEmit --project tsconfig.json
```
Expected: no errors (or only pre-existing ones unrelated to `features/leads/`).

- [ ] **Step 3: Commit**

```bash
git add features/leads/lib/queries.ts features/leads/lib/access.ts
git commit -m "feat(leads): add DB query layer"
```

---

## Task 5: Collection API `/api/leads`

**Files:**
- Create: `app/api/leads/route.ts`

- [ ] **Step 1: Write route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listLeads, createLead } from "@/features/leads/lib/queries";
import type { StageNum } from "@/features/leads/lib/stages";
import type { UserContext } from "@/features/leads/lib/types";

async function getUser(): Promise<{ user: UserContext } | { error: NextResponse }> {
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const denied = await requireTileAccess("leads");
    if (denied) return { error: denied };
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { user: { id: dbUser.id, email: dbUser.email, role: dbUser.role } };
}

export async function GET(req: NextRequest) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { user } = r;
    const sp = req.nextUrl.searchParams;
    const stageStr = sp.get("stage");
    const ownerStr = sp.get("owner");
    const q = sp.get("q") ?? undefined;
    const filter = {
        stage: stageStr !== null ? (Number(stageStr) as StageNum) : undefined,
        ownerUserId: ownerStr === "me" ? ("me" as const) : (ownerStr ? Number(ownerStr) : undefined),
        q,
    };
    try {
        const leads = await listLeads(user, filter);
        return NextResponse.json({ leads, total: leads.length });
    } catch (err: any) {
        console.error("[/api/leads GET]", err);
        return NextResponse.json({ error: "Failed to list leads", detail: err.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { user } = r;
    try {
        const body = await req.json();
        if (!body?.company_name || typeof body.company_name !== "string" || body.company_name.trim().length === 0) {
            return NextResponse.json({ error: "company_name required" }, { status: 400 });
        }
        const lead = await createLead({
            company_name: body.company_name.trim(),
            website: body.website ?? null,
            industry: body.industry ?? null,
            owner_user_id: body.owner_user_id ?? undefined,
            is_private: !!body.is_private,
            primary_contact: body.primary_contact ?? undefined,
        }, user);
        return NextResponse.json(lead, { status: 201 });
    } catch (err: any) {
        console.error("[/api/leads POST]", err);
        return NextResponse.json({ error: "Failed to create lead", detail: err.message }, { status: 500 });
    }
}
```

- [ ] **Step 2: Type-check + smoke test**

Run `npx tsc --noEmit`. Then start dev server (`npm run dev`, `SKIP_AUTH=true`) and in another shell:
```bash
curl -X POST http://localhost:3000/api/leads -H "content-type: application/json" -d '{"company_name":"Test GmbH"}'
curl http://localhost:3000/api/leads
```
Expected: 201 with new lead, then GET returns list with one entry.

- [ ] **Step 3: Commit**

```bash
git add app/api/leads/route.ts
git commit -m "feat(leads): add /api/leads GET + POST"
```

---

## Task 6: Item API `/api/leads/[id]`

**Files:**
- Create: `app/api/leads/[id]/route.ts`

- [ ] **Step 1: Write route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getLeadById, updateLead, deleteLead } from "@/features/leads/lib/queries";
import type { UserContext } from "@/features/leads/lib/types";

async function getUser(): Promise<{ user: UserContext } | { error: NextResponse }> {
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const denied = await requireTileAccess("leads");
    if (denied) return { error: denied };
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { user: { id: dbUser.id, email: dbUser.email, role: dbUser.role } };
}

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const lead = await getLeadById(id, r.user);
        if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(lead);
    } catch (err: any) {
        console.error("[/api/leads/[id] GET]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const body = await req.json();
        const updated = await updateLead(id, body, r.user);
        if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(updated);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        console.error("[/api/leads/[id] PATCH]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
    const r = await getUser();
    if ("error" in r) return r.error;
    const { id } = await params;
    try {
        const ok = await deleteLead(id, r.user);
        if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        console.error("[/api/leads/[id] DELETE]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
```

- [ ] **Step 2: Smoke test** (dev server running)

```bash
# Replace <id> with the ID from Task 5's POST response
curl http://localhost:3000/api/leads/<id>
curl -X PATCH http://localhost:3000/api/leads/<id> -H "content-type: application/json" -d '{"industry":"Software"}'
```
Expected: 200 with full lead, then 200 with `industry: "Software"`.

- [ ] **Step 3: Commit**

```bash
git add app/api/leads/\[id\]/route.ts
git commit -m "feat(leads): add /api/leads/[id] GET/PATCH/DELETE"
```

---

## Task 7: Stage-change API `/api/leads/[id]/stage`

**Files:**
- Create: `app/api/leads/[id]/stage/route.ts`

- [ ] **Step 1: Write route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { changeStage } from "@/features/leads/lib/queries";
import type { UserContext } from "@/features/leads/lib/types";
import type { StageNum, CloseReason } from "@/features/leads/lib/stages";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const denied = await requireTileAccess("leads");
    if (denied) return denied;
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return NextResponse.json({ error: "User not found" }, { status: 401 });
    const user: UserContext = { id: dbUser.id, email: dbUser.email, role: dbUser.role };

    const { id } = await params;
    try {
        const body = await req.json();
        const to = Number(body.to_stage);
        if (!Number.isInteger(to) || to < 0 || to > 9) {
            return NextResponse.json({ error: "to_stage must be 0..9" }, { status: 400 });
        }
        const reason = body.close_reason === undefined ? null : (body.close_reason as CloseReason | null);
        const updated = await changeStage(id, to as StageNum, reason, user);
        if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json(updated);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "INVALID_CLOSE_REASON" || err.message === "CLOSE_REASON_NOT_ALLOWED") {
            return NextResponse.json({ error: err.message }, { status: 400 });
        }
        console.error("[/api/leads/[id]/stage POST]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
```

- [ ] **Step 2: Smoke test**

```bash
curl -X POST http://localhost:3000/api/leads/<id>/stage -H "content-type: application/json" -d '{"to_stage":1}'
curl -X POST http://localhost:3000/api/leads/<id>/stage -H "content-type: application/json" -d '{"to_stage":9,"close_reason":"Lost"}'
```
Expected: 200 with `stage: 1`, then 200 with `stage: 9, close_reason: "Lost"`.

- [ ] **Step 3: Commit**

```bash
git add app/api/leads/\[id\]/stage/route.ts
git commit -m "feat(leads): add stage-change endpoint"
```

---

## Task 8: Tile registration + i18n + color

**Files:**
- Modify: `shared/lib/tiles/tile-registry.ts`
- Modify: `features/landing/components/landing-page.tsx`
- Modify: `shared/lib/auth/tile-access.ts`
- Modify: `messages/de.json`
- Modify: `messages/en.json`

- [ ] **Step 1: Add `leads` entry to server-side registry**

In `shared/lib/tiles/tile-registry.ts`, append to `TILES`:
```ts
{ key: "leads", label: "Leads", description: "Vertriebs-CRM für neue Projekt-Leads mit KI-Research" },
```

- [ ] **Step 2: Add `leads` tile + `lime` color to client-side landing page**

In `features/landing/components/landing-page.tsx`:

Add to `ALL_TILES` array (after `diagram-generator`):
```ts
{ key: "leads", href: "/leads", icon: "🎯", tileKey: "leads", color: "lime" },
```

Add to `GRADIENTS` map:
```ts
lime: "from-lime-500/80 via-transparent to-lime-500/80",
```

Add to `TEXT_COLORS` map:
```ts
lime: "group-hover:text-lime-300 text-lime-400",
```

- [ ] **Step 3: Route→tile mapping (doc consistency)**

In `shared/lib/auth/tile-access.ts`, add to `ROUTE_TILE_MAP`:
```ts
"/api/leads": "leads",
```

- [ ] **Step 4: German translations**

In `messages/de.json`:

Add under `Tiles`:
```json
"leads": {
    "title": "Leads",
    "description": "Neue Projekte auf dem Radar — Kontakte, Status, Notizen und KI-gestützte Recherche.",
    "cta": "Pipeline öffnen"
}
```

Add top-level `Leads` namespace:
```json
"Leads": {
    "title": "Leads",
    "filters": {
        "allStages": "Alle Stages",
        "myLeads": "Meine Leads",
        "allOwners": "Alle Owner",
        "search": "Firma oder Notiz suchen…"
    },
    "view": {
        "list": "Liste",
        "kanban": "Kanban"
    },
    "actions": {
        "newLead": "+ Neuer Lead",
        "deleteLead": "Lead löschen",
        "confirmDelete": "Lead wirklich löschen? Das kann nicht rückgängig gemacht werden.",
        "changeStage": "Stage ändern",
        "markPrivate": "Privat markieren"
    },
    "tabs": {
        "overview": "Übersicht",
        "contacts": "Kontakte",
        "notes": "Notizen",
        "research": "Recherche",
        "history": "Historie"
    },
    "fields": {
        "companyName": "Firma",
        "website": "Website",
        "industry": "Branche",
        "employeeRange": "Mitarbeiter",
        "country": "Land",
        "hqCity": "HQ-Stadt",
        "owner": "Owner",
        "stage": "Stage",
        "primaryContact": "Hauptkontakt",
        "name": "Name",
        "role": "Rolle",
        "email": "E-Mail",
        "phone": "Telefon"
    },
    "stages": {
        "0": "TBD",
        "1": "Kontakt aufnehmen",
        "2": "RFP",
        "3": "Discovery",
        "4": "Demo",
        "5": "Angebot",
        "6": "Vertrag",
        "7": "Gewonnen",
        "8": "Hold",
        "9": "Closed"
    },
    "closeReasons": {
        "Lost": "Verloren",
        "Withdrawn": "Zurückgezogen",
        "NoDecision": "Keine Entscheidung",
        "null": "Ohne Begründung"
    },
    "toasts": {
        "created": "Lead angelegt",
        "updated": "Gespeichert",
        "stageChanged": "Stage aktualisiert",
        "deleted": "Lead gelöscht",
        "error": "Fehler beim Speichern"
    },
    "empty": {
        "title": "Noch keine Leads",
        "body": "Leg den ersten Lead an und erfasse potenzielle Neukunden."
    },
    "notes": {
        "placeholder": "Notizen (Markdown unterstützt)…",
        "savedAt": "Gespeichert um {time}"
    },
    "history": {
        "title": "Stage-Historie",
        "entry": "{user} · {from} → {to}",
        "entryInitial": "{user} angelegt (→ {to})",
        "withReason": "{user} · {from} → {to} ({reason})"
    }
}
```

- [ ] **Step 5: English translations**

Parallel structure in `messages/en.json`, English strings (`"title": "Leads"`, stages as defined in `stages.ts.label_en`, etc.). Keep keys identical to de.json.

- [ ] **Step 6: Verify translations load**

Start dev server, visit `/`. Expected: new tile "Leads" with 🎯 icon, lime color, visible for admin user.

- [ ] **Step 7: Commit**

```bash
git add shared/lib/tiles/tile-registry.ts \
        features/landing/components/landing-page.tsx \
        shared/lib/auth/tile-access.ts \
        messages/de.json messages/en.json
git commit -m "feat(leads): register tile + i18n + lime color"
```

---

## Task 9: Stage-badge component

**Files:**
- Create: `features/leads/components/stage-badge.tsx`

- [ ] **Step 1: Write component**

```tsx
import { useTranslations } from "next-intl";
import { stageByNum, type StageNum } from "@/features/leads/lib/stages";
import type { CloseReason } from "@/features/leads/lib/stages";

const COLOR_CLS: Record<string, string> = {
    slate: "bg-slate-800 text-slate-300 border-slate-600",
    sky: "bg-sky-900/50 text-sky-300 border-sky-700",
    cyan: "bg-cyan-900/50 text-cyan-300 border-cyan-700",
    teal: "bg-teal-900/50 text-teal-300 border-teal-700",
    indigo: "bg-indigo-900/50 text-indigo-300 border-indigo-700",
    violet: "bg-violet-900/50 text-violet-300 border-violet-700",
    fuchsia: "bg-fuchsia-900/50 text-fuchsia-300 border-fuchsia-700",
    emerald: "bg-emerald-900/50 text-emerald-300 border-emerald-700",
    amber: "bg-amber-900/50 text-amber-300 border-amber-700",
    rose: "bg-rose-900/50 text-rose-300 border-rose-700",
};

export function StageBadge({ stage, closeReason }: { stage: StageNum; closeReason?: CloseReason | null }) {
    const t = useTranslations("Leads.stages");
    const s = stageByNum(stage);
    const cls = COLOR_CLS[s.color] ?? COLOR_CLS.slate;
    const label = t(String(stage));
    const suffix = stage === 9 && closeReason ? ` · ${closeReason}` : "";
    return (
        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
            <span className="mr-1 font-mono opacity-60">{stage}</span>{label}{suffix}
        </span>
    );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/leads/components/stage-badge.tsx
git commit -m "feat(leads): add StageBadge component"
```

---

## Task 10: List page + Dashboard client + NewLeadModal

**Files:**
- Create: `app/[locale]/leads/page.tsx`
- Create: `features/leads/components/leads-dashboard.tsx`
- Create: `features/leads/components/new-lead-modal.tsx`

- [ ] **Step 1: Server page**

```tsx
// app/[locale]/leads/page.tsx
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { LeadsDashboard } from "@/features/leads/components/leads-dashboard";
import { PageTitle } from "@/shared/components/page-title";
import { getTranslations } from "next-intl/server";

export default async function LeadsPage() {
    const session = await auth();
    if (!session?.user?.email && process.env.SKIP_AUTH !== "true") {
        redirect("/api/auth/signin?callbackUrl=/leads");
    }
    const t = await getTranslations("Leads");
    return (
        <>
            <PageTitle title={t("title")} />
            <div className="p-6">
                <LeadsDashboard />
            </div>
        </>
    );
}
```

- [ ] **Step 2: Dashboard client**

```tsx
// features/leads/components/leads-dashboard.tsx
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Input } from "@/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Button } from "@/shared/components/ui/button";
import { Loader2, Lock } from "lucide-react";
import { StageBadge } from "./stage-badge";
import { NewLeadModal } from "./new-lead-modal";
import type { LeadListItem } from "@/features/leads/lib/types";
import { STAGES } from "@/features/leads/lib/stages";

export function LeadsDashboard() {
    const t = useTranslations("Leads");
    const [leads, setLeads] = useState<LeadListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [stage, setStage] = useState<string>("all");
    const [owner, setOwner] = useState<string>("me");
    const [q, setQ] = useState("");
    const [showNewModal, setShowNewModal] = useState(false);

    async function load() {
        setLoading(true);
        const sp = new URLSearchParams();
        if (stage !== "all") sp.set("stage", stage);
        if (owner !== "all") sp.set("owner", owner);
        if (q.trim()) sp.set("q", q.trim());
        try {
            const res = await fetch(`/api/leads?${sp.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setLeads(data.leads ?? []);
            } else {
                setLeads([]);
            }
        } finally {
            setLoading(false);
        }
    }
    useEffect(() => { load(); }, [stage, owner]);
    useEffect(() => {
        const h = setTimeout(load, 300);
        return () => clearTimeout(h);
    }, [q]);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <Select value={stage} onValueChange={setStage}>
                    <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t("filters.allStages")}</SelectItem>
                        {STAGES.map(s => (
                            <SelectItem key={s.num} value={String(s.num)}>{s.num} · {t(`stages.${s.num}`)}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Select value={owner} onValueChange={setOwner}>
                    <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="me">{t("filters.myLeads")}</SelectItem>
                        <SelectItem value="all">{t("filters.allOwners")}</SelectItem>
                    </SelectContent>
                </Select>
                <Input
                    className="max-w-xs"
                    placeholder={t("filters.search")}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                />
                <div className="flex-1" />
                <Button onClick={() => setShowNewModal(true)}>{t("actions.newLead")}</Button>
            </div>

            {loading ? (
                <div className="flex items-center gap-2 text-slate-400"><Loader2 className="w-4 h-4 animate-spin" />Loading…</div>
            ) : leads.length === 0 ? (
                <div className="rounded-xl border border-[#2d3136] bg-[#1a1d21] p-8 text-center">
                    <h3 className="text-white text-lg font-semibold">{t("empty.title")}</h3>
                    <p className="mt-2 text-slate-400">{t("empty.body")}</p>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-[#2d3136] bg-[#1a1d21]">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-900/40 text-slate-400">
                            <tr>
                                <th className="text-left px-4 py-2">{t("fields.companyName")}</th>
                                <th className="text-left px-4 py-2">{t("fields.stage")}</th>
                                <th className="text-left px-4 py-2">{t("fields.owner")}</th>
                                <th className="text-left px-4 py-2">{t("fields.primaryContact")}</th>
                                <th className="text-left px-4 py-2">{t("fields.industry")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {leads.map(l => (
                                <tr key={l.id} className="border-t border-[#2d3136] hover:bg-slate-900/30 transition">
                                    <td className="px-4 py-2">
                                        <Link href={`/leads/${l.id}`} className="text-white hover:text-lime-300 font-medium flex items-center gap-2">
                                            {l.company_name}
                                            {l.is_private && <Lock className="w-3 h-3 text-slate-500" />}
                                        </Link>
                                    </td>
                                    <td className="px-4 py-2"><StageBadge stage={l.stage} closeReason={l.close_reason} /></td>
                                    <td className="px-4 py-2 text-slate-300">{l.owner_name}</td>
                                    <td className="px-4 py-2 text-slate-300">{l.primary_contact_name ?? "—"}</td>
                                    <td className="px-4 py-2 text-slate-400">{l.industry ?? "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {showNewModal && (
                <NewLeadModal
                    open={showNewModal}
                    onClose={() => setShowNewModal(false)}
                    onCreated={() => { setShowNewModal(false); load(); }}
                />
            )}
        </div>
    );
}
```

- [ ] **Step 3: NewLeadModal**

```tsx
// features/leads/components/new-lead-modal.tsx
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import { Loader2 } from "lucide-react";

export function NewLeadModal({
    open, onClose, onCreated,
}: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
    const t = useTranslations("Leads");
    const [company, setCompany] = useState("");
    const [website, setWebsite] = useState("");
    const [industry, setIndustry] = useState("");
    const [contactName, setContactName] = useState("");
    const [contactEmail, setContactEmail] = useState("");
    const [isPrivate, setIsPrivate] = useState(false);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!company.trim()) return;
        setSaving(true);
        setErr(null);
        try {
            const res = await fetch("/api/leads", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    company_name: company.trim(),
                    website: website.trim() || null,
                    industry: industry.trim() || null,
                    is_private: isPrivate,
                    primary_contact: contactName.trim()
                        ? { name: contactName.trim(), email: contactEmail.trim() || null }
                        : undefined,
                }),
            });
            if (!res.ok) throw new Error(await res.text());
            const lead = await res.json();
            onCreated(lead.id);
        } catch (e: any) {
            setErr(e.message);
        } finally {
            setSaving(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="bg-[#0F1629] border-[#2d3136] text-white">
                <DialogHeader><DialogTitle>{t("actions.newLead")}</DialogTitle></DialogHeader>
                <form onSubmit={submit} className="space-y-3">
                    <div>
                        <Label>{t("fields.companyName")} *</Label>
                        <Input value={company} onChange={(e) => setCompany(e.target.value)} required autoFocus />
                    </div>
                    <div>
                        <Label>{t("fields.website")}</Label>
                        <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" />
                    </div>
                    <div>
                        <Label>{t("fields.industry")}</Label>
                        <Input value={industry} onChange={(e) => setIndustry(e.target.value)} />
                    </div>
                    <div className="pt-2 border-t border-[#2d3136]">
                        <Label className="text-slate-400">{t("fields.primaryContact")}</Label>
                    </div>
                    <div>
                        <Label>{t("fields.name")}</Label>
                        <Input value={contactName} onChange={(e) => setContactName(e.target.value)} />
                    </div>
                    <div>
                        <Label>{t("fields.email")}</Label>
                        <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} type="email" />
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#2d3136]">
                        <Label htmlFor="priv">{t("actions.markPrivate")}</Label>
                        <Switch id="priv" checked={isPrivate} onCheckedChange={setIsPrivate} />
                    </div>
                    {err && <p className="text-rose-400 text-sm">{err}</p>}
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={onClose}>Abbrechen</Button>
                        <Button type="submit" disabled={saving || !company.trim()}>
                            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("actions.newLead")}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 4: Verify list page**

Start dev server (`SKIP_AUTH=true npm run dev`). Navigate to `/leads`. Expected: empty state initially, then click `+ Neuer Lead`, fill form, submit → lead appears in table. Click company name → navigates to `/leads/<id>` (404 page for now, next task fixes).

- [ ] **Step 5: Commit**

```bash
git add app/\[locale\]/leads/page.tsx \
        features/leads/components/leads-dashboard.tsx \
        features/leads/components/new-lead-modal.tsx
git commit -m "feat(leads): list page + dashboard + new-lead modal"
```

---

## Task 11: Detail page shell + tabs

**Files:**
- Create: `app/[locale]/leads/[id]/page.tsx`
- Create: `features/leads/components/lead-detail.tsx`
- Create: `features/leads/components/stage-change-dialog.tsx`

- [ ] **Step 1: Server page**

```tsx
// app/[locale]/leads/[id]/page.tsx
import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import { LeadDetail } from "@/features/leads/components/lead-detail";
import { PageTitle } from "@/shared/components/page-title";

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string; locale: string }> }) {
    const session = await auth();
    if (!session?.user?.email && process.env.SKIP_AUTH !== "true") {
        redirect("/api/auth/signin?callbackUrl=/leads");
    }
    const { id } = await params;
    return (
        <>
            <PageTitle title="Lead" />
            <div className="p-6">
                <LeadDetail leadId={id} />
            </div>
        </>
    );
}
```

- [ ] **Step 2: Stage-change dialog**

```tsx
// features/leads/components/stage-change-dialog.tsx
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { STAGES, CLOSE_REASONS, type StageNum, type CloseReason } from "@/features/leads/lib/stages";

export function StageChangeDialog({
    open, currentStage, onClose, onConfirm,
}: {
    open: boolean;
    currentStage: StageNum;
    onClose: () => void;
    onConfirm: (stage: StageNum, closeReason: CloseReason | null) => Promise<void>;
}) {
    const t = useTranslations("Leads");
    const [stage, setStage] = useState<StageNum>(currentStage);
    const [reason, setReason] = useState<CloseReason | "none">("none");
    const [saving, setSaving] = useState(false);

    async function confirm() {
        setSaving(true);
        try {
            await onConfirm(stage, stage === 9 && reason !== "none" ? reason : null);
        } finally {
            setSaving(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="bg-[#0F1629] border-[#2d3136] text-white">
                <DialogHeader><DialogTitle>{t("actions.changeStage")}</DialogTitle></DialogHeader>
                <div className="space-y-3">
                    <Select value={String(stage)} onValueChange={(v) => setStage(Number(v) as StageNum)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {STAGES.map(s => <SelectItem key={s.num} value={String(s.num)}>{s.num} · {t(`stages.${s.num}`)}</SelectItem>)}
                        </SelectContent>
                    </Select>
                    {stage === 9 && (
                        <Select value={reason} onValueChange={(v) => setReason(v as any)}>
                            <SelectTrigger><SelectValue placeholder="Grund" /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">{t("closeReasons.null")}</SelectItem>
                                {CLOSE_REASONS.map(r => <SelectItem key={r} value={r}>{t(`closeReasons.${r}`)}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    )}
                    <div className="flex justify-end gap-2 pt-2">
                        <Button variant="outline" onClick={onClose}>Abbrechen</Button>
                        <Button onClick={confirm} disabled={saving}>OK</Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 3: Detail client shell (tabs, header, delete)**

```tsx
// features/leads/components/lead-detail.tsx
"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { Button } from "@/shared/components/ui/button";
import { Loader2, Trash2, Lock, LockOpen, ExternalLink } from "lucide-react";
import { StageBadge } from "./stage-badge";
import { StageChangeDialog } from "./stage-change-dialog";
import { OverviewTab } from "./overview-tab";
import { NotesTab } from "./notes-tab";
import { HistoryTab } from "./history-tab";
import type { LeadDetail as LeadDetailType } from "@/features/leads/lib/types";
import type { StageNum, CloseReason } from "@/features/leads/lib/stages";

export function LeadDetail({ leadId }: { leadId: string }) {
    const t = useTranslations("Leads");
    const router = useRouter();
    const [lead, setLead] = useState<LeadDetailType | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFoundState, setNotFoundState] = useState(false);
    const [stageDialog, setStageDialog] = useState(false);
    const [me, setMe] = useState<{ id: number; role: string } | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [leadRes, meRes] = await Promise.all([
                fetch(`/api/leads/${leadId}`),
                fetch(`/api/workspace/me`),
            ]);
            if (leadRes.status === 404) { setNotFoundState(true); return; }
            if (leadRes.ok) setLead(await leadRes.json());
            if (meRes.ok) {
                const m = await meRes.json();
                setMe({ id: m.id, role: m.role });
            }
        } finally { setLoading(false); }
    }, [leadId]);
    useEffect(() => { load(); }, [load]);

    async function changeStage(to: StageNum, reason: CloseReason | null) {
        const res = await fetch(`/api/leads/${leadId}/stage`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ to_stage: to, close_reason: reason }),
        });
        if (res.ok) {
            setStageDialog(false);
            await load();
        }
    }

    async function togglePrivate() {
        if (!lead) return;
        await fetch(`/api/leads/${leadId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ is_private: !lead.is_private }),
        });
        await load();
    }

    async function onDelete() {
        if (!confirm(t("actions.confirmDelete"))) return;
        const res = await fetch(`/api/leads/${leadId}`, { method: "DELETE" });
        if (res.ok) router.push("/leads");
    }

    if (loading) return <div className="flex items-center gap-2 text-slate-400"><Loader2 className="w-4 h-4 animate-spin" />Loading…</div>;
    if (notFoundState || !lead) return <div className="text-slate-400">Lead nicht gefunden oder kein Zugriff.</div>;

    const canEdit = me && (me.role === "admin" || me.id === lead.owner_user_id);

    return (
        <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1">
                    <h1 className="text-3xl font-bold text-white truncate">{lead.company_name}</h1>
                    {lead.website && (
                        <a href={lead.website} target="_blank" rel="noreferrer" className="text-lime-400 hover:text-lime-300 inline-flex items-center gap-1 text-sm">
                            {lead.website}<ExternalLink className="w-3 h-3" />
                        </a>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button onClick={() => canEdit && setStageDialog(true)} disabled={!canEdit} className={canEdit ? "cursor-pointer" : "cursor-not-allowed"}>
                            <StageBadge stage={lead.stage} closeReason={lead.close_reason} />
                        </button>
                        <span className="text-slate-400 text-sm">Owner: {lead.owner_name}</span>
                        {canEdit && (
                            <Button size="sm" variant="ghost" onClick={togglePrivate} className="text-slate-400 hover:text-white">
                                {lead.is_private ? <Lock className="w-3.5 h-3.5 mr-1" /> : <LockOpen className="w-3.5 h-3.5 mr-1" />}
                                {lead.is_private ? t("actions.markPrivate") : t("actions.markPrivate")}
                            </Button>
                        )}
                    </div>
                </div>
                {canEdit && (
                    <Button variant="outline" size="icon" onClick={onDelete} className="text-rose-400 hover:text-rose-300 border-rose-900/50">
                        <Trash2 className="w-4 h-4" />
                    </Button>
                )}
            </div>

            <Tabs defaultValue="overview">
                <TabsList>
                    <TabsTrigger value="overview">{t("tabs.overview")}</TabsTrigger>
                    <TabsTrigger value="notes">{t("tabs.notes")}</TabsTrigger>
                    <TabsTrigger value="history">{t("tabs.history")}</TabsTrigger>
                </TabsList>
                <TabsContent value="overview" className="pt-4"><OverviewTab lead={lead} canEdit={!!canEdit} onReload={load} /></TabsContent>
                <TabsContent value="notes" className="pt-4"><NotesTab lead={lead} canEdit={!!canEdit} /></TabsContent>
                <TabsContent value="history" className="pt-4"><HistoryTab history={lead.stage_history} /></TabsContent>
            </Tabs>

            {stageDialog && (
                <StageChangeDialog
                    open={stageDialog}
                    currentStage={lead.stage}
                    onClose={() => setStageDialog(false)}
                    onConfirm={changeStage}
                />
            )}
        </div>
    );
}
```

- [ ] **Step 4: Verify `/api/workspace/me` exists**

Run:
```bash
grep -r "workspace/me" app/api/workspace/ | head
```
Expected: returns matching route. If not, create a minimal `/api/workspace/me/route.ts` that returns `{id, email, role}` for the session user. **Note:** Based on exploration this endpoint exists (referenced in landing-page.tsx for `/tiles`). If it doesn't return `{id, role}` directly but only tiles, adjust `LeadDetail.load` to fetch a different endpoint. Task 15 verifies this.

- [ ] **Step 5: Commit**

```bash
git add app/\[locale\]/leads/\[id\]/page.tsx \
        features/leads/components/lead-detail.tsx \
        features/leads/components/stage-change-dialog.tsx
git commit -m "feat(leads): detail page shell with tabs + stage-change dialog"
```

---

## Task 12: Overview tab (inline edit + primary contact)

**Files:**
- Create: `features/leads/components/overview-tab.tsx`

For M1 the Enrichment-Button is rendered but **disabled** (with tooltip "Kommt in M2"). The inline-edit pattern writes via `PATCH /api/leads/[id]`. Primary contact is a small inline form that POSTs to a helper endpoint `/api/leads/[id]/contacts/primary` — for M1, we piggyback this on the existing PATCH endpoint by adding a server-side `primary_contact` convenience field handler in `updateLead`. To avoid API bloat, the UI calls a *dedicated* endpoint we add in the same task:

- [ ] **Step 1: Add `/api/leads/[id]/contacts/primary` endpoint**

Create `app/api/leads/[id]/contacts/primary/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { upsertPrimaryContact } from "@/features/leads/lib/queries";
import type { UserContext } from "@/features/leads/lib/types";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const denied = await requireTileAccess("leads");
    if (denied) return denied;
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return NextResponse.json({ error: "User not found" }, { status: 401 });
    const user: UserContext = { id: dbUser.id, email: dbUser.email, role: dbUser.role };
    const { id } = await params;
    try {
        const body = await req.json();
        if (!body?.name || !body.name.trim()) return NextResponse.json({ error: "name required" }, { status: 400 });
        const contact = await upsertPrimaryContact(id, {
            name: body.name.trim(),
            role: body.role ?? null,
            email: body.email ?? null,
            phone: body.phone ?? null,
        }, user);
        return NextResponse.json(contact);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        if (err.message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
        console.error("[primary-contact]", err);
        return NextResponse.json({ error: "Failed", detail: err.message }, { status: 500 });
    }
}
```

- [ ] **Step 2: Write `overview-tab.tsx`**

```tsx
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Button } from "@/shared/components/ui/button";
import { Sparkles, Loader2 } from "lucide-react";
import type { LeadDetail } from "@/features/leads/lib/types";

export function OverviewTab({ lead, canEdit, onReload }: { lead: LeadDetail; canEdit: boolean; onReload: () => void }) {
    const t = useTranslations("Leads");
    const [industry, setIndustry] = useState(lead.industry ?? "");
    const [employees, setEmployees] = useState(lead.employee_range ?? "");
    const [country, setCountry] = useState(lead.country ?? "");
    const [city, setCity] = useState(lead.hq_city ?? "");
    const [website, setWebsite] = useState(lead.website ?? "");

    const primary = lead.contacts.find(c => c.is_primary);
    const [cName, setCName] = useState(primary?.name ?? "");
    const [cRole, setCRole] = useState(primary?.role ?? "");
    const [cEmail, setCEmail] = useState(primary?.email ?? "");
    const [cPhone, setCPhone] = useState(primary?.phone ?? "");

    const [saving, setSaving] = useState(false);

    async function saveFields() {
        setSaving(true);
        await fetch(`/api/leads/${lead.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ industry, employee_range: employees, country, hq_city: city, website }),
        });
        setSaving(false);
        onReload();
    }

    async function saveContact() {
        if (!cName.trim()) return;
        setSaving(true);
        await fetch(`/api/leads/${lead.id}/contacts/primary`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: cName, role: cRole || null, email: cEmail || null, phone: cPhone || null }),
        });
        setSaving(false);
        onReload();
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
            <section className="space-y-3">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-white">Firma</h2>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled
                        title="Kommt in M2 (Enrichment-Milestone)"
                        className="opacity-50"
                    >
                        <Sparkles className="w-3.5 h-3.5 mr-1.5" />Daten anreichern
                    </Button>
                </div>
                <Field label={t("fields.website")} value={website} onChange={setWebsite} disabled={!canEdit} />
                <Field label={t("fields.industry")} value={industry} onChange={setIndustry} disabled={!canEdit} />
                <Field label={t("fields.employeeRange")} value={employees} onChange={setEmployees} disabled={!canEdit} />
                <Field label={t("fields.country")} value={country} onChange={setCountry} disabled={!canEdit} />
                <Field label={t("fields.hqCity")} value={city} onChange={setCity} disabled={!canEdit} />
                {canEdit && (
                    <Button onClick={saveFields} disabled={saving}>
                        {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Speichern
                    </Button>
                )}
            </section>

            <section className="space-y-3">
                <h2 className="text-lg font-semibold text-white">{t("fields.primaryContact")}</h2>
                <Field label={t("fields.name")} value={cName} onChange={setCName} disabled={!canEdit} />
                <Field label={t("fields.role")} value={cRole} onChange={setCRole} disabled={!canEdit} />
                <Field label={t("fields.email")} value={cEmail} onChange={setCEmail} type="email" disabled={!canEdit} />
                <Field label={t("fields.phone")} value={cPhone} onChange={setCPhone} disabled={!canEdit} />
                {canEdit && (
                    <Button onClick={saveContact} disabled={!cName.trim() || saving}>
                        {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Kontakt speichern
                    </Button>
                )}
            </section>
        </div>
    );
}

function Field({ label, value, onChange, disabled, type = "text" }: {
    label: string; value: string; onChange: (v: string) => void; disabled?: boolean; type?: string;
}) {
    return (
        <div>
            <Label className="text-slate-400 text-xs">{label}</Label>
            <Input value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} type={type} />
        </div>
    );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/api/leads/\[id\]/contacts/primary/route.ts \
        features/leads/components/overview-tab.tsx
git commit -m "feat(leads): overview tab + primary-contact endpoint"
```

---

## Task 13: Notes tab (markdown with auto-save) + History tab

**Files:**
- Create: `features/leads/components/notes-tab.tsx`
- Create: `features/leads/components/history-tab.tsx`

- [ ] **Step 1: Notes tab**

```tsx
// features/leads/components/notes-tab.tsx
"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Textarea } from "@/shared/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { LeadDetail } from "@/features/leads/lib/types";

export function NotesTab({ lead, canEdit }: { lead: LeadDetail; canEdit: boolean }) {
    const t = useTranslations("Leads.notes");
    const [text, setText] = useState(lead.notes_md ?? "");
    const [savedAt, setSavedAt] = useState<Date | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const initialRef = useRef(lead.notes_md ?? "");

    useEffect(() => {
        if (!canEdit) return;
        if (text === initialRef.current) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(async () => {
            const res = await fetch(`/api/leads/${lead.id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ notes_md: text }),
            });
            if (res.ok) {
                initialRef.current = text;
                setSavedAt(new Date());
            }
        }, 500);
        return () => { if (timer.current) clearTimeout(timer.current); };
    }, [text, lead.id, canEdit]);

    return (
        <Tabs defaultValue="edit">
            <div className="flex items-center justify-between">
                <TabsList>
                    <TabsTrigger value="edit">Bearbeiten</TabsTrigger>
                    <TabsTrigger value="preview">Vorschau</TabsTrigger>
                </TabsList>
                {savedAt && (
                    <span className="text-slate-500 text-xs">{t("savedAt", { time: savedAt.toLocaleTimeString() })}</span>
                )}
            </div>
            <TabsContent value="edit">
                <Textarea
                    className="min-h-[400px] font-mono text-sm"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={t("placeholder")}
                    disabled={!canEdit}
                />
            </TabsContent>
            <TabsContent value="preview">
                <div className="prose prose-invert max-w-none rounded-md border border-[#2d3136] bg-[#1a1d21] p-4 min-h-[400px]">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{text || "_(leer)_"}</ReactMarkdown>
                </div>
            </TabsContent>
        </Tabs>
    );
}
```

- [ ] **Step 2: History tab**

```tsx
// features/leads/components/history-tab.tsx
"use client";
import { useTranslations } from "next-intl";
import type { LeadStageHistoryEntry } from "@/features/leads/lib/types";

export function HistoryTab({ history }: { history: LeadStageHistoryEntry[] }) {
    const t = useTranslations("Leads");
    if (history.length === 0) return <p className="text-slate-400">Keine Historie.</p>;
    return (
        <ol className="space-y-2">
            {history.map(h => (
                <li key={h.id} className="flex items-center gap-3 rounded-md border border-[#2d3136] bg-[#1a1d21] px-3 py-2 text-sm">
                    <time className="text-slate-500 font-mono text-xs">{new Date(h.changed_at).toLocaleString()}</time>
                    <span className="text-white font-medium">{h.changed_by_name ?? `User #${h.changed_by}`}</span>
                    <span className="text-slate-400">·</span>
                    {h.from_stage === null ? (
                        <span className="text-slate-400">angelegt (→ {h.to_stage} {t(`stages.${h.to_stage}`)})</span>
                    ) : (
                        <span className="text-slate-400">
                            {h.from_stage} {t(`stages.${h.from_stage}`)} → {h.to_stage} {t(`stages.${h.to_stage}`)}
                            {h.close_reason && <span className="ml-1 text-rose-400">({h.close_reason})</span>}
                        </span>
                    )}
                </li>
            ))}
        </ol>
    );
}
```

- [ ] **Step 3: Commit**

```bash
git add features/leads/components/notes-tab.tsx \
        features/leads/components/history-tab.tsx
git commit -m "feat(leads): notes tab (md auto-save) + history tab"
```

---

## Task 14: End-to-end browser verification

**Files:** none (manual + screenshot)

- [ ] **Step 1: Start dev server with local DB**

```bash
cd Nexus-App && SKIP_AUTH=true npm run dev
```
Wait for "Ready in …". Confirm port 3000.

- [ ] **Step 2: Check dashboard tile**

Open http://localhost:3000/de. Expected: new "Leads" tile with 🎯 icon and lime-colored rotating gradient on hover.

- [ ] **Step 3: Create a lead**

Click "Leads" tile → lands on `/leads`. Click `+ Neuer Lead`. Fill:
- Firma: `Muster GmbH`
- Website: `https://muster.de`
- Branche: `Maschinenbau`
- Primary contact name: `Max Mustermann`
- Email: `max@muster.de`

Submit. Expected: modal closes, table shows 1 row with stage badge `0 · TBD`, owner, primary contact `Max Mustermann`, industry `Maschinenbau`.

- [ ] **Step 4: Open lead detail, verify tabs**

Click the company name. Expected:
- Header: company name, clickable website (opens new tab), stage badge, owner name, private/public toggle, delete icon
- **Übersicht tab** shows the structured fields in edit inputs and a primary contact section with `Max Mustermann` pre-filled
- "Daten anreichern"-Button visible but disabled with tooltip
- **Notizen tab** has empty textarea; type `# Hallo **Welt**` → after 500 ms auto-save toast "Gespeichert um …" appears
- **Historie tab** shows one entry: `<now> · TestAccount angelegt (→ 0 TBD)`

- [ ] **Step 5: Change stage twice**

Click stage badge in header → dialog. Pick "1 · Kontakt aufnehmen" → OK. Expected: header updates to stage 1, history tab adds entry `0 TBD → 1 Kontakt aufnehmen`.

Click stage badge again. Pick "9 · Closed". Expected: close-reason dropdown appears with options Lost / Withdrawn / NoDecision / Ohne Begründung. Pick Lost → OK. Header shows `9 · Closed · Lost`, history adds entry.

- [ ] **Step 6: Privacy flag + cross-user verification (optional but recommended)**

If a second non-admin test user exists: log in as them (via Entra ID or test account), visit /leads. Expected: lead visible since `is_private=0`. Toggle private (as admin) — second user no longer sees it.

- [ ] **Step 7: Delete lead**

Click trash icon → confirm. Expected: redirect to `/leads`, table empty.

- [ ] **Step 8: Screenshots for PR**

From the repo root:
```bash
node test-login.mjs http://localhost:3000
```
Screenshots land in `screenshots/`. Find `leads-*.png` equivalents (or just manually screenshot the dashboard tile, list, detail page → attach to the PR).

- [ ] **Step 9: Type-check + lint**

```bash
cd Nexus-App && npx tsc --noEmit && npm run lint
```
Expected: no new errors.

- [ ] **Step 10: Commit any remaining fixes as "chore(leads)"**

---

## Task 15: Deploy to production (direct prod, no staging — per user instruction)

- [ ] **Step 1: Push branch**

```bash
git push -u origin feature/leads-tile
```

- [ ] **Step 2: Open PR**

```bash
gh pr create --title "feat(leads): M1 base CRM (schema, list, detail, stage, notes, history)" --body "$(cat <<'EOF'
## Summary
- New **Leads** tile for sales pipeline (separate from Kunden-Hub).
- DB: 4 tables (`Leads`, `LeadContacts`, `LeadResearchReports`, `LeadStageHistory`) via migration 027.
- List view with stage/owner filters + search.
- Detail page with tabs: Übersicht (inline-edit + primary contact), Notizen (markdown auto-save), Historie (stage audit).
- 10-stage pipeline (0..9) with `close_reason` for stage 9.
- Tile access via existing `WorkspaceTilePermissions` (admin seeded; non-admins opt-in via admin UI).
- Lead-level privacy flag (`is_private` = only owner/admin).

Part of Leads Tile MVP — spec: [docs/superpowers/specs/2026-04-22-leads-tile-design.md](docs/superpowers/specs/2026-04-22-leads-tile-design.md). M2 (enrichment) follows; button placeholder already in UI.

## Test plan
- [x] Lokaler Dev-Server (SKIP_AUTH=true): Dashboard-Tile erscheint (🎯 lime)
- [x] `/leads` Liste + Filter (stage, owner=me/all, search)
- [x] `+ Neuer Lead` Modal → POST /api/leads
- [x] Detail-Page Tabs (Übersicht, Notizen, Historie)
- [x] Stage-Change inkl. close_reason für Stage 9
- [x] Notizen auto-save (debounced 500ms)
- [x] Delete flow
- [ ] Prod-Migration 027 gegen nexus-prod
- [ ] Prod-Deploy via `gh workflow run deploy.yml -f environment=production`
- [ ] Smoke-Test auf https://rsm-nxs-prd-8r2.azurewebsites.net/de/leads

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Merge PR**

Use `gh pr merge <number> --squash --delete-branch` once CI passes (if CI exists) or immediately otherwise.

- [ ] **Step 4: Run migration 027 against Prod**

Per memory `reference_migrate_endpoint.md`, via `/api/migrate` on the deployed app (AZURE SQL firewall blocks local `migrate:prod` from unknown IPs). Grab `AUTH_SECRET` from App-Service config:

```bash
curl -X POST https://rsm-nxs-prd-8r2.azurewebsites.net/api/migrate \
    -H "content-type: application/json" \
    -H "x-migrate-secret: <AUTH_SECRET>" \
    -d '{}'
```
Expected: JSON response listing `027_leads.sql` as applied.

Alternative: trigger via local `npm run migrate:prod` once firewall-allowed IP is added. Memory notes staging-DB is out of quota; skip staging.

- [ ] **Step 5: Deploy to production**

```bash
gh workflow run deploy.yml -f environment=production
```
Watch run: `gh run list --workflow=deploy.yml --limit=3`.

- [ ] **Step 6: Prod smoke test**

Visit https://rsm-nxs-prd-8r2.azurewebsites.net/de (login via Entra). Expected: Leads tile visible for admin accounts. Click → create → verify list and detail flow end-to-end.

- [ ] **Step 7: Update memory**

Update `memory/MEMORY.md` and the related project-memory file to reflect M1 shipped.

---

## Self-Review

**Spec coverage check (against 2026-04-22-leads-tile-design.md):**

- §1 Scope: Tile + sales CRM + AI placeholder → covered (Task 8, 12 stub button)
- §2 Data model: Leads + 3 others → Task 1 migration
- §3 API: collection, item, stage → Tasks 5, 6, 7; primary-contact upsert → Task 12; contacts full CRUD / enrich / research are M3/M2/M4 (explicitly out of M1)
- §4 UI: `/leads` list → Task 10; `/leads/[id]` detail with Übersicht/Notizen/Historie → Tasks 11, 12, 13; tile registration → Task 8; Kanban view → M5
- §5 AI: disabled button visible → Task 12 Step 2 (M2 activates)
- §6 Access: `requireTileAccess` + canSee/canEdit → Task 3 + every API route
- §7 Phasing: this is M1 exactly

**Placeholders:** no "TBD/TODO/implement later" in code blocks; one comment note in Task 11 Step 4 about verifying `/api/workspace/me` — instruction-level, not a placeholder, with fallback guidance.

**Type consistency:** `UserContext`, `Lead`, `LeadDetail`, `CloseReason`, `StageNum`, method names (`listLeads`, `getLeadById`, `updateLead`, `deleteLead`, `changeStage`, `upsertPrimaryContact`) are consistent across Tasks 4, 5, 6, 7, 12.

**Known risks carried into the plan:**
1. `/api/workspace/me` endpoint shape — mitigated in Task 11 Step 4 with a verify-or-create step.
2. `parseJson` helper — not needed in M1 since `enrichment_json` is only written in M2. Omitted from imports.
3. `<TabsList>` styling expected from existing Radix wrapper — verified available in §exploration report.
