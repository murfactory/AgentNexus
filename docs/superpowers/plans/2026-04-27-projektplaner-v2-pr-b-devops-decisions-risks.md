# Projektplaner V2 — PR B: Decisions/Risks aus Azure DevOps

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Decisions und Risks im Projektplaner-Detail werden ab sofort aus Azure DevOps Custom Work Item Types (`Decision`, `Risk`) gelesen und nur dort editiert. Read-only-Anzeige in Nexus mit P×I-Heatmap-Chip, State-Farben, Drilldown-Drawer und Deep-Link nach DevOps.

**Architecture:** Neue WIQL-basierten API-Endpoints filtern Work Items per `Project.devops_project_name` + `Project.devops_area_path`. Bestehende `decisions-table.tsx` / `risks-table.tsx` werden umgebaut (read-only). Die alten DB-Routes liefern 410 Gone, die DB-Tabellen + Repos bleiben in M1 unangetastet (Cleanup separater Folge-PR).

**Tech Stack:** Next.js 15 App Router, bestehende `AzureDevOpsService` (WIQL + Batch-Fetch), Hardcoded WIT-Konfiguration in `wit-config.ts`.

**Spec:** [docs/superpowers/specs/2026-04-27-projektplaner-v2-status-snapshots-and-devops-design.md](../specs/2026-04-27-projektplaner-v2-status-snapshots-and-devops-design.md)

**Voraussetzungen:** PR A ist gemerged + auf Prod deployed. Worktree für PR B wird vom dann aktuellen `origin/main` aus erstellt (dasselbe Worktree-Verzeichnis kann wiederverwendet werden, neuer Branch `feature/projektplaner-devops-decisions-risks`).

---

## File Structure

**Created:**
- `features/projektplaner/lib/devops/wit-config.ts` — Hardcoded WIT-Type-Namen + Field Reference Names
- `features/projektplaner/lib/devops/decisions-risks-client.ts` — WIQL-Helper + ADO→Nexus-Mapping + Auth-Helper
- `app/api/projektplaner/projekte/[id]/devops/decisions/route.ts` — GET-Endpoint
- `app/api/projektplaner/projekte/[id]/devops/risks/route.ts` — GET-Endpoint
- `features/projektplaner/components/decision-drawer.tsx` — read-only Drilldown-Drawer für Decisions
- `features/projektplaner/components/risk-drawer.tsx` — read-only Drilldown-Drawer für Risks
- `docs/projektplaner-devops-setup.md` — Setup-Anleitung für Custom WITs in ADO

**Modified:**
- `features/projektplaner/types/index.ts` — neue Typen `DevOpsDecisionItem`, `DevOpsRiskItem`, `RiskScoreLevel`
- `features/projektplaner/components/decisions-table.tsx` — komplett umgebaut (read-only, fetcht aus `/devops/decisions`)
- `features/projektplaner/components/risks-table.tsx` — komplett umgebaut (read-only, fetcht aus `/devops/risks`)
- `app/api/projektplaner/projekte/[id]/decisions/route.ts` — alle Methoden → 410 Gone
- `app/api/projektplaner/projekte/[id]/decisions/[did]/route.ts` — alle Methoden → 410 Gone
- `app/api/projektplaner/projekte/[id]/risks/route.ts` — alle Methoden → 410 Gone
- `app/api/projektplaner/projekte/[id]/risks/[rid]/route.ts` — alle Methoden → 410 Gone

**NOT touched (M1):**
- `features/projektplaner/lib/db/decisions-repo.ts` (bleibt für späteres Cleanup-PR)
- `features/projektplaner/lib/db/risks-repo.ts` (dito)
- DB-Tabellen `Decisions`, `Risks` (dito)
- `features/projektplaner/lib/export/pptx-generator.ts` (das PPT zieht aktuell live aus DB-Decisions/Risks; in PR B bleibt das so — die PPT-Repräsentation wird in einem späteren Folge-PR auf DevOps umgestellt, sobald die Decisions/Risks dort wirklich gepflegt werden)

---

## Task 1: Worktree von aktuellem main

**Files:** none (worktree management)

- [ ] **Step 1: Sicherstellen dass main aktuell ist**

```bash
git fetch origin main
```

- [ ] **Step 2: Neuer Branch im selben Worktree (oder neuer Worktree)**

Im Worktree, der bereits für PR A genutzt wurde:

```bash
git checkout main && git pull --ff-only
git checkout -b feature/projektplaner-devops-decisions-risks
```

Falls der PR-A-Worktree noch nicht aufgeräumt ist oder Konflikte hat, alternativ neuen Worktree per `superpowers:using-git-worktrees`-Skill anlegen.

- [ ] **Step 3: Verify**

```bash
git status
git log --oneline -5
```

Erwartet: `feature/projektplaner-devops-decisions-risks` aktiv, sauberer Working Tree, neueste main-Commits sichtbar (PR A merged).

---

## Task 2: WIT-Konfiguration

**Files:**
- Create: `features/projektplaner/lib/devops/wit-config.ts`

- [ ] **Step 1: Schreibe die Config**

```ts
// Hardcoded ADO Custom Work Item Type configuration.
// Falls die Reference Names im RSM-ADO-Tenant abweichen, hier anpassen +
// redeployen. Setup-Anleitung: docs/projektplaner-devops-setup.md.

export const ADO_DECISION_WIT_TYPE = "Decision";
export const ADO_RISK_WIT_TYPE = "Risk";

export const ADO_FIELDS = {
  decisionDate: "Custom.DecisionDate",
  probability: "Custom.Probability",
  impact: "Custom.Impact",
  identifiedDate: "Custom.IdentifiedDate",
  mitigationPlan: "Custom.MitigationPlan",
} as const;

export type RiskLevel = "Low" | "Medium" | "High";

export function riskScore(p: RiskLevel | null, i: RiskLevel | null): number {
  const v = (l: RiskLevel | null): number =>
    l === "High" ? 3 : l === "Medium" ? 2 : l === "Low" ? 1 : 0;
  return v(p) * v(i);
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/lib/devops/wit-config.ts
git commit -m "feat(projektplaner): hardcoded ADO WIT config (Decision + Risk)"
```

---

## Task 3: Types — `DevOpsDecisionItem`, `DevOpsRiskItem`

**Files:**
- Modify: `features/projektplaner/types/index.ts`

- [ ] **Step 1: Add new types at the bottom of the file**

```ts
import type { RiskLevel } from "../lib/devops/wit-config";

export interface DevOpsItemBase {
  ado_id: number;
  title: string;
  state: string;
  state_category: "Proposed" | "InProgress" | "Resolved" | "Completed" | "Removed" | "Unknown";
  owner_display_name: string | null;
  owner_email: string | null;
  description_html: string | null;
  tags: string[];
  area_path: string;
  iteration_path: string | null;
  ado_url: string;
  changed_date: string; // ISO datetime
}

export interface DevOpsDecisionItem extends DevOpsItemBase {
  decision_date: string | null; // ISO date
}

export interface DevOpsRiskItem extends DevOpsItemBase {
  probability: RiskLevel | null;
  impact: RiskLevel | null;
  identified_date: string | null; // ISO date
  mitigation_plan_html: string | null;
}
```

> Note: `RiskLevel` import is at the file top — move it there if your file already has imports grouped.

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/types/index.ts
git commit -m "feat(projektplaner): DevOps Decision/Risk item types"
```

---

## Task 4: `decisions-risks-client.ts` — Auth + WIQL + Mapping

**Files:**
- Create: `features/projektplaner/lib/devops/decisions-risks-client.ts`

- [ ] **Step 1: Write the lib**

```ts
import { auth } from "@/auth";
import { AzureDevOpsService, type ADOWorkItem } from "@/shared/lib/services/azure-devops-service";
import { ADO_API_VERSION } from "@/shared/config/defaults";
import {
  ADO_DECISION_WIT_TYPE,
  ADO_RISK_WIT_TYPE,
  ADO_FIELDS,
  type RiskLevel,
} from "./wit-config";
import type {
  DevOpsDecisionItem,
  DevOpsRiskItem,
  DevOpsItemBase,
} from "../../types";

/**
 * Get an authenticated AzureDevOpsService scoped to the *projektplaner* tile.
 * The existing getAuthenticatedDevOpsService() helper is gated on the devops
 * tile, which projektplaner users may not have. We intentionally don't reuse
 * it here.
 */
export async function getDevOpsServiceForProjektplaner(): Promise<
  { service: AzureDevOpsService } | { error: { message: string; status: number } }
> {
  const session = await auth();
  if (!session?.accessToken) {
    return { error: { message: "no_devops_token", status: 401 } };
  }
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    return { error: { message: "AZURE_DEVOPS_ORG not configured", status: 500 } };
  }
  return { service: new AzureDevOpsService(session.accessToken, org) };
}

const STATE_CATEGORY: Record<string, DevOpsItemBase["state_category"]> = {
  // Decision states
  Proposed: "Proposed",
  Approved: "Resolved",
  Rejected: "Removed",
  Superseded: "Removed",
  // Risk states
  Open: "Proposed",
  Mitigating: "InProgress",
  Accepted: "Resolved",
  Transferred: "Resolved",
  Closed: "Completed",
  // Common
  Removed: "Removed",
};

function categorize(state: string): DevOpsItemBase["state_category"] {
  return STATE_CATEGORY[state] ?? "Unknown";
}

function parseRiskLevel(v: unknown): RiskLevel | null {
  if (v === "Low" || v === "Medium" || v === "High") return v;
  return null;
}

function parseTags(v: unknown): string[] {
  if (typeof v !== "string" || v.trim().length === 0) return [];
  return v.split(";").map((s) => s.trim()).filter((s) => s.length > 0);
}

function adoUrl(org: string, projectName: string, id: number): string {
  return `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(projectName)}/_workitems/edit/${id}`;
}

function toBase(
  item: ADOWorkItem,
  org: string,
  projectName: string,
): DevOpsItemBase {
  const f = item.fields as Record<string, unknown>;
  const assignedTo = f["System.AssignedTo"] as
    | { displayName?: string; uniqueName?: string }
    | string
    | undefined;
  const ownerDisplay = typeof assignedTo === "object"
    ? assignedTo?.displayName ?? null
    : null;
  const ownerEmail = typeof assignedTo === "object"
    ? assignedTo?.uniqueName ?? null
    : null;
  const state = String(f["System.State"] ?? "Unknown");

  return {
    ado_id: item.id,
    title: String(f["System.Title"] ?? "Untitled"),
    state,
    state_category: categorize(state),
    owner_display_name: ownerDisplay,
    owner_email: ownerEmail,
    description_html: (f["System.Description"] as string | undefined) ?? null,
    tags: parseTags(f["System.Tags"]),
    area_path: String(f["System.AreaPath"] ?? ""),
    iteration_path: (f["System.IterationPath"] as string | undefined) ?? null,
    ado_url: adoUrl(org, projectName, item.id),
    changed_date: String(f["System.ChangedDate"] ?? new Date().toISOString()),
  };
}

function decisionFromAdo(
  item: ADOWorkItem,
  org: string,
  projectName: string,
): DevOpsDecisionItem {
  const f = item.fields as Record<string, unknown>;
  return {
    ...toBase(item, org, projectName),
    decision_date: (f[ADO_FIELDS.decisionDate] as string | undefined) ?? null,
  };
}

function riskFromAdo(
  item: ADOWorkItem,
  org: string,
  projectName: string,
): DevOpsRiskItem {
  const f = item.fields as Record<string, unknown>;
  return {
    ...toBase(item, org, projectName),
    probability: parseRiskLevel(f[ADO_FIELDS.probability]),
    impact: parseRiskLevel(f[ADO_FIELDS.impact]),
    identified_date: (f[ADO_FIELDS.identifiedDate] as string | undefined) ?? null,
    mitigation_plan_html: (f[ADO_FIELDS.mitigationPlan] as string | undefined) ?? null,
  };
}

interface QueryOpts {
  service: AzureDevOpsService;
  org: string;
  projectName: string;
  areaPath?: string | null;
}

/**
 * Run a WIQL query and batch-fetch full item details. Returns raw ADOWorkItem[].
 * Throws if the WIT type does not exist (caller should map the error).
 */
async function queryWits(opts: QueryOpts, witType: string, orderField: string): Promise<ADOWorkItem[]> {
  const { service, projectName, areaPath } = opts;
  const escapedType = witType.replace(/'/g, "''");
  const escapedProject = projectName.replace(/'/g, "''");
  const areaClause = areaPath
    ? `AND [System.AreaPath] UNDER '${areaPath.replace(/'/g, "''")}'`
    : "";
  const wiql = {
    query: `SELECT [System.Id] FROM WorkItems
            WHERE [System.TeamProject] = '${escapedProject}'
              AND [System.WorkItemType] = '${escapedType}'
              ${areaClause}
              AND [System.State] <> 'Removed'
            ORDER BY [${orderField}] DESC`,
  };

  // service.fetch is private — go via getWorkItemsFromWeb-shaped flow:
  // Re-implement minimally because we need a custom WIQL.
  const result = await (service as unknown as {
    fetch: (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;
  }).fetch(`${encodeURIComponent(projectName)}/_apis/wit/wiql?api-version=${ADO_API_VERSION}`, {
    method: "POST",
    body: JSON.stringify(wiql),
  });

  const refs = (result.workItems as { id: number; url: string }[] | undefined) ?? [];
  if (refs.length === 0) return [];

  // Batch-fetch details (max 200 per request)
  const ids = refs.map((r) => r.id);
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));

  const all: ADOWorkItem[] = [];
  for (const chunk of chunks) {
    const r = await (service as unknown as {
      fetch: (path: string, init?: RequestInit) => Promise<{ value: ADOWorkItem[] }>;
    }).fetch(
      `${encodeURIComponent(projectName)}/_apis/wit/workitems?ids=${chunk.join(",")}&api-version=${ADO_API_VERSION}&$expand=relations`,
    );
    all.push(...r.value);
  }
  return all;
}

export async function listDecisions(
  opts: QueryOpts,
): Promise<DevOpsDecisionItem[]> {
  const items = await queryWits(opts, ADO_DECISION_WIT_TYPE, ADO_FIELDS.decisionDate);
  return items.map((i) => decisionFromAdo(i, opts.org, opts.projectName));
}

export async function listRisks(
  opts: QueryOpts,
): Promise<DevOpsRiskItem[]> {
  const items = await queryWits(opts, ADO_RISK_WIT_TYPE, ADO_FIELDS.identifiedDate);
  // Server-side sort by riskScore desc, then identifiedDate desc
  const mapped = items.map((i) => riskFromAdo(i, opts.org, opts.projectName));
  return mapped.sort((a, b) => {
    const sa = scoreOrZero(a);
    const sb = scoreOrZero(b);
    if (sb !== sa) return sb - sa;
    return (b.identified_date ?? "").localeCompare(a.identified_date ?? "");
  });
}

function scoreOrZero(r: DevOpsRiskItem): number {
  if (!r.probability || !r.impact) return 0;
  const v = (l: RiskLevel | null) => (l === "High" ? 3 : l === "Medium" ? 2 : l === "Low" ? 1 : 0);
  return v(r.probability) * v(r.impact);
}
```

> Note: `AzureDevOpsService.fetch` is private; we cast to access it. If the
> existing service later exposes a public WIQL helper, refactor to use it.
> The cast is intentional and isolated to this file.

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/lib/devops/decisions-risks-client.ts
git commit -m "feat(projektplaner): DevOps client — WIQL queries + ADO→Nexus mapping for Decisions/Risks"
```

---

## Task 5: GET `/devops/decisions` route

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/devops/decisions/route.ts`

- [ ] **Step 1: Write the route**

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { canReadProject } from "@/features/projektplaner/lib/rbac";
import {
  getDevOpsServiceForProjektplaner,
  listDecisions,
} from "@/features/projektplaner/lib/devops/decisions-risks-client";
import { ADO_DECISION_WIT_TYPE } from "@/features/projektplaner/lib/devops/wit-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canReadProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  if (!project.devops_project_name) {
    return NextResponse.json({ items: [], unconfigured: true });
  }

  const svc = await getDevOpsServiceForProjektplaner();
  if ("error" in svc) {
    return NextResponse.json({ error: svc.error.message }, { status: svc.error.status });
  }

  try {
    const items = await listDecisions({
      service: svc.service,
      org: process.env.AZURE_DEVOPS_ORG ?? "",
      projectName: project.devops_project_name,
      areaPath: project.devops_area_path ?? null,
    });
    return NextResponse.json({ items });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Detect "WIT not found" — ADO returns a 400 with a TF... error code
    if (/WorkItemType|TF401232|TF237108/.test(msg)) {
      return NextResponse.json(
        { items: [], wit_missing: true, wit_type: ADO_DECISION_WIT_TYPE },
        { status: 200 },
      );
    }
    console.error("list decisions failed:", err);
    return NextResponse.json({ error: "devops_query_failed", detail: msg }, { status: 502 });
  }
}
```

- [ ] **Step 2: Type-check + manual smoke**

```bash
npx tsc --noEmit
npm run dev
```

Hit `GET /api/projektplaner/projekte/<id>/devops/decisions` for a project
with `devops_project_name=null` → `{ items: [], unconfigured: true }`.

- [ ] **Step 3: Commit**

```bash
git add "app/api/projektplaner/projekte/[id]/devops/decisions/route.ts"
git commit -m "feat(projektplaner): GET /devops/decisions — read from ADO custom WIT"
```

---

## Task 6: GET `/devops/risks` route

**Files:**
- Create: `app/api/projektplaner/projekte/[id]/devops/risks/route.ts`

- [ ] **Step 1: Write the route** (analog zu Decisions, mit `listRisks` + `ADO_RISK_WIT_TYPE`)

```ts
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getProject } from "@/features/projektplaner/lib/db/projects-repo";
import { canReadProject } from "@/features/projektplaner/lib/rbac";
import {
  getDevOpsServiceForProjektplaner,
  listRisks,
} from "@/features/projektplaner/lib/devops/decisions-risks-client";
import { ADO_RISK_WIT_TYPE } from "@/features/projektplaner/lib/devops/wit-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const me = await getUserByEmail(session.user.email);
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const denied = await requireTileAccess("projektplaner");
  if (denied) return denied;

  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canReadProject(project, me))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  if (!project.devops_project_name) {
    return NextResponse.json({ items: [], unconfigured: true });
  }

  const svc = await getDevOpsServiceForProjektplaner();
  if ("error" in svc) {
    return NextResponse.json({ error: svc.error.message }, { status: svc.error.status });
  }

  try {
    const items = await listRisks({
      service: svc.service,
      org: process.env.AZURE_DEVOPS_ORG ?? "",
      projectName: project.devops_project_name,
      areaPath: project.devops_area_path ?? null,
    });
    return NextResponse.json({ items });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/WorkItemType|TF401232|TF237108/.test(msg)) {
      return NextResponse.json(
        { items: [], wit_missing: true, wit_type: ADO_RISK_WIT_TYPE },
        { status: 200 },
      );
    }
    console.error("list risks failed:", err);
    return NextResponse.json({ error: "devops_query_failed", detail: msg }, { status: 502 });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add "app/api/projektplaner/projekte/[id]/devops/risks/route.ts"
git commit -m "feat(projektplaner): GET /devops/risks — read from ADO custom WIT with P×I sort"
```

---

## Task 7: Old `/decisions` + `/risks` routes return 410 Gone

**Files:**
- Modify: `app/api/projektplaner/projekte/[id]/decisions/route.ts`
- Modify: `app/api/projektplaner/projekte/[id]/decisions/[did]/route.ts`
- Modify: `app/api/projektplaner/projekte/[id]/risks/route.ts`
- Modify: `app/api/projektplaner/projekte/[id]/risks/[rid]/route.ts`

- [ ] **Step 1: Replace each file's body with a 410-Gone stub**

For each of the four files, replace the entire content with:

```ts
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GONE_BODY = {
  error: "moved_to_devops",
  message:
    "Decisions/Risks werden jetzt aus Azure DevOps gelesen. Setup-Anleitung: docs/projektplaner-devops-setup.md",
  new_endpoints: {
    decisions: "GET /api/projektplaner/projekte/[id]/devops/decisions",
    risks: "GET /api/projektplaner/projekte/[id]/devops/risks",
  },
} as const;

function gone() {
  return NextResponse.json(GONE_BODY, { status: 410 });
}

export async function GET() { return gone(); }
export async function POST() { return gone(); }
export async function PUT() { return gone(); }
export async function PATCH() { return gone(); }
export async function DELETE() { return gone(); }
```

(Same content in all four files; the routing is method-based and Next.js requires explicit handlers per file.)

> Note: this leaves `decisions-repo.ts`/`risks-repo.ts` and the DB tables in
> place. The PPT-Generator (`pptx-generator.ts`) still calls `listDecisions` /
> `listRisks` from the DB-repos directly (not via API) for the weekly PPT
> render — that path remains functional. PPT migration to DevOps source =
> separate Folge-PR.

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add "app/api/projektplaner/projekte/[id]/decisions/route.ts" "app/api/projektplaner/projekte/[id]/decisions/[did]/route.ts" "app/api/projektplaner/projekte/[id]/risks/route.ts" "app/api/projektplaner/projekte/[id]/risks/[rid]/route.ts"
git commit -m "feat(projektplaner): old /decisions and /risks routes return 410 Gone with migration hint"
```

---

## Task 8: `decision-drawer.tsx` — read-only drilldown

**Files:**
- Create: `features/projektplaner/components/decision-drawer.tsx`

- [ ] **Step 1: Write the component**

```tsx
"use client";

import { useEffect } from "react";
import type { DevOpsDecisionItem } from "../types";

const STATE_BG: Record<string, string> = {
  Proposed: "bg-white/10 text-white/90",
  Approved: "bg-green-500/30 text-green-200",
  Rejected: "bg-gray-500/30 text-gray-200",
  Superseded: "bg-gray-500/30 text-gray-200",
};

export function DecisionDrawer({
  item,
  onClose,
}: {
  item: DevOpsDecisionItem | null;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    if (item) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item) return null;
  const stateBg = STATE_BG[item.state] ?? "bg-white/10 text-white/90";

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="w-full max-w-xl bg-[#0B1120] border-l border-[#2d3136] shadow-2xl flex flex-col">
        <header className="flex items-center justify-between px-5 py-3 border-b border-[#2d3136] gap-3">
          <div className="min-w-0">
            <div className="text-xs text-blue-300 font-medium">DECISION · #{item.ado_id}</div>
            <div className="text-base font-semibold text-white truncate">{item.title}</div>
          </div>
          <button type="button" onClick={onClose} className="text-white/60 hover:text-white text-xl leading-none px-2" aria-label="Schließen">×</button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-sm text-white/85">
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${stateBg}`}>{item.state}</span>
            {item.owner_display_name && (
              <span className="text-white/70">Owner: {item.owner_display_name}</span>
            )}
            {item.decision_date && (
              <span className="text-white/70">Datum: {item.decision_date}</span>
            )}
            {item.tags.length > 0 && (
              <div className="flex gap-1 flex-wrap">
                {item.tags.map((t) => (
                  <span key={t} className="text-xs px-1.5 py-0.5 rounded border border-[#2d3136] text-white/60">{t}</span>
                ))}
              </div>
            )}
          </div>

          {item.description_html ? (
            <div
              className="rounded border border-[#2d3136] bg-[#1a1d21] p-3 prose prose-invert max-w-none text-sm"
              // ADO Description is HTML; trust ADO content. If untrusted org, sanitize.
              dangerouslySetInnerHTML={{ __html: item.description_html }}
            />
          ) : (
            <div className="text-white/40 italic">Keine Beschreibung in DevOps gepflegt.</div>
          )}
        </div>

        <footer className="px-5 py-3 border-t border-[#2d3136]">
          <a
            href={item.ado_url}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-sm text-blue-400 hover:text-blue-300 underline"
          >
            🔗 In Azure DevOps öffnen
          </a>
        </footer>
      </aside>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektplaner/components/decision-drawer.tsx
git commit -m "feat(projektplaner): decision-drawer — read-only ADO Decision drilldown"
```

---

## Task 9: `risk-drawer.tsx` — read-only drilldown with P×I

**Files:**
- Create: `features/projektplaner/components/risk-drawer.tsx`

- [ ] **Step 1: Write the component**

```tsx
"use client";

import { useEffect } from "react";
import type { DevOpsRiskItem } from "../types";
import { riskScore, type RiskLevel } from "../lib/devops/wit-config";

const STATE_BG: Record<string, string> = {
  Open: "bg-white/10 text-white/90",
  Mitigating: "bg-yellow-500/30 text-yellow-200",
  Accepted: "bg-green-500/30 text-green-200",
  Transferred: "bg-green-500/30 text-green-200",
  Closed: "bg-gray-500/30 text-gray-200",
};

function pixiClass(score: number): string {
  if (score === 0) return "bg-white/10 text-white/60";
  if (score <= 2) return "bg-green-500/30 text-green-200";
  if (score <= 4) return "bg-yellow-500/30 text-yellow-200";
  return "bg-red-500/30 text-red-200";
}

function shortLevel(l: RiskLevel | null): string {
  if (l === "Low") return "L";
  if (l === "Medium") return "M";
  if (l === "High") return "H";
  return "—";
}

export function RiskDrawer({
  item,
  onClose,
}: {
  item: DevOpsRiskItem | null;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    if (item) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item) return null;
  const score = riskScore(item.probability, item.impact);
  const stateBg = STATE_BG[item.state] ?? "bg-white/10 text-white/90";

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="w-full max-w-xl bg-[#0B1120] border-l border-[#2d3136] shadow-2xl flex flex-col">
        <header className="flex items-center justify-between px-5 py-3 border-b border-[#2d3136] gap-3">
          <div className="min-w-0">
            <div className="text-xs text-orange-300 font-medium">RISK · #{item.ado_id}</div>
            <div className="text-base font-semibold text-white truncate">{item.title}</div>
          </div>
          <button type="button" onClick={onClose} className="text-white/60 hover:text-white text-xl leading-none px-2" aria-label="Schließen">×</button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-sm text-white/85">
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-xs font-mono font-medium ${pixiClass(score)}`}>
              P×I {shortLevel(item.probability)}×{shortLevel(item.impact)} ({score || "—"})
            </span>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${stateBg}`}>{item.state}</span>
            {item.owner_display_name && (
              <span className="text-white/70">Owner: {item.owner_display_name}</span>
            )}
            {item.identified_date && (
              <span className="text-white/70">Identified: {item.identified_date}</span>
            )}
            {item.tags.length > 0 && (
              <div className="flex gap-1 flex-wrap">
                {item.tags.map((t) => (
                  <span key={t} className="text-xs px-1.5 py-0.5 rounded border border-[#2d3136] text-white/60">{t}</span>
                ))}
              </div>
            )}
          </div>

          <section>
            <h3 className="text-xs uppercase tracking-wide text-white/50 mb-1">Risk</h3>
            {item.description_html ? (
              <div
                className="rounded border border-[#2d3136] bg-[#1a1d21] p-3 prose prose-invert max-w-none text-sm"
                dangerouslySetInnerHTML={{ __html: item.description_html }}
              />
            ) : (
              <div className="text-white/40 italic">Keine Beschreibung in DevOps gepflegt.</div>
            )}
          </section>

          <section>
            <h3 className="text-xs uppercase tracking-wide text-white/50 mb-1">Mitigation</h3>
            {item.mitigation_plan_html ? (
              <div
                className="rounded border border-[#2d3136] bg-[#1a1d21] p-3 prose prose-invert max-w-none text-sm"
                dangerouslySetInnerHTML={{ __html: item.mitigation_plan_html }}
              />
            ) : (
              <div className="text-white/40 italic">Kein Mitigation-Plan hinterlegt.</div>
            )}
          </section>
        </div>

        <footer className="px-5 py-3 border-t border-[#2d3136]">
          <a
            href={item.ado_url}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-sm text-blue-400 hover:text-blue-300 underline"
          >
            🔗 In Azure DevOps öffnen
          </a>
        </footer>
      </aside>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add features/projektplaner/components/risk-drawer.tsx
git commit -m "feat(projektplaner): risk-drawer — read-only ADO Risk drilldown with P×I + Mitigation"
```

---

## Task 10: Rebuild `decisions-table.tsx` (read-only from DevOps)

**Files:**
- Modify: `features/projektplaner/components/decisions-table.tsx` (komplette Neufassung)

- [ ] **Step 1: Replace the entire file content**

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { DevOpsDecisionItem } from "../types";
import { DecisionDrawer } from "./decision-drawer";

const STATE_DOT: Record<string, string> = {
  Proposed: "bg-white/40",
  Approved: "bg-green-500",
  Rejected: "bg-gray-500",
  Superseded: "bg-gray-500",
};

interface ApiResponse {
  items?: DevOpsDecisionItem[];
  unconfigured?: boolean;
  wit_missing?: boolean;
  wit_type?: string;
  error?: string;
}

export function DecisionsTable({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<DevOpsDecisionItem[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "unconfigured" | "wit_missing" | "auth" | "error">("loading");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<DevOpsDecisionItem | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    setErrMsg(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${projectId}/devops/decisions`);
      if (res.status === 401) { setState("auth"); return; }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrMsg(body.detail ?? body.error ?? `HTTP ${res.status}`);
        setState("error");
        return;
      }
      const j = (await res.json()) as ApiResponse;
      if (j.unconfigured) { setState("unconfigured"); return; }
      if (j.wit_missing) { setState("wit_missing"); return; }
      setItems(j.items ?? []);
      setState("ok");
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Laden fehlgeschlagen");
      setState("error");
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") {
    return <div className="text-sm text-white/50 py-4">Lade Decisions aus Azure DevOps…</div>;
  }
  if (state === "auth") {
    return (
      <div className="rounded border border-yellow-500/40 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-100">
        Bitte erneut bei Microsoft anmelden, um Decisions aus Azure DevOps zu laden.
        <a href="/api/auth/signin" className="underline ml-2">Sign in</a>
      </div>
    );
  }
  if (state === "unconfigured") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Verknüpfe das Projekt mit Azure DevOps in den Settings, um Decisions anzuzeigen.
      </div>
    );
  }
  if (state === "wit_missing") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/70">
        Im verknüpften Azure-DevOps-Projekt existiert kein Work Item Type "Decision".
        Setup-Anleitung: <code className="text-blue-300">docs/projektplaner-devops-setup.md</code>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
        Decisions konnten nicht geladen werden: {errMsg ?? "unbekannter Fehler"}
        <button type="button" onClick={load} className="ml-3 underline">Erneut laden</button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Noch keine Decisions im verknüpften DevOps-Projekt.
      </div>
    );
  }

  return (
    <>
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#0f1216] text-white/60 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-3 py-2 font-medium w-32">Datum</th>
              <th className="text-left px-3 py-2 font-medium">Titel</th>
              <th className="text-left px-3 py-2 font-medium w-40">Owner</th>
              <th className="text-left px-3 py-2 font-medium w-32">State</th>
              <th className="text-right px-3 py-2 font-medium w-12"></th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => {
              const dot = STATE_DOT[d.state] ?? "bg-white/40";
              return (
                <tr
                  key={d.ado_id}
                  className="border-t border-[#2d3136] hover:bg-white/5 cursor-pointer"
                  onClick={() => setSelected(d)}
                >
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{d.decision_date ?? "—"}</td>
                  <td className="px-3 py-2 text-white">{d.title}</td>
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{d.owner_display_name ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 text-white/80">
                      <span className={`inline-block w-2 h-2 rounded-full ${dot}`} />
                      {d.state}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <a
                      href={d.ado_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-white/40 hover:text-white inline-flex"
                      onClick={(e) => e.stopPropagation()}
                      aria-label="In DevOps öffnen"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <DecisionDrawer item={selected} onClose={() => setSelected(null)} />
    </>
  );
}
```

- [ ] **Step 2: Type-check + visual smoke (after Custom WITs are set up in ADO + verknüpftes Projekt vorhanden)**

```bash
npx tsc --noEmit
npm run dev
```

In `/de/projektplaner/projekte/<id>` Logs-Tab öffnen — Decisions-Tabelle zeigt Empty-State / Items je nach ADO-Setup.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/components/decisions-table.tsx
git commit -m "feat(projektplaner): decisions-table — read-only from ADO custom WIT with drawer"
```

---

## Task 11: Rebuild `risks-table.tsx` (read-only from DevOps)

**Files:**
- Modify: `features/projektplaner/components/risks-table.tsx` (komplette Neufassung)

- [ ] **Step 1: Replace the entire file content**

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { DevOpsRiskItem } from "../types";
import { riskScore, type RiskLevel } from "../lib/devops/wit-config";
import { RiskDrawer } from "./risk-drawer";

const STATE_DOT: Record<string, string> = {
  Open: "bg-white/40",
  Mitigating: "bg-yellow-400",
  Accepted: "bg-green-500",
  Transferred: "bg-green-500",
  Closed: "bg-gray-500",
};

interface ApiResponse {
  items?: DevOpsRiskItem[];
  unconfigured?: boolean;
  wit_missing?: boolean;
  error?: string;
}

function shortLevel(l: RiskLevel | null): string {
  if (l === "Low") return "L";
  if (l === "Medium") return "M";
  if (l === "High") return "H";
  return "—";
}

function pixiClass(score: number): string {
  if (score === 0) return "bg-white/10 text-white/60";
  if (score <= 2) return "bg-green-500/30 text-green-200";
  if (score <= 4) return "bg-yellow-500/30 text-yellow-200";
  return "bg-red-500/30 text-red-200";
}

export function RisksTable({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<DevOpsRiskItem[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "unconfigured" | "wit_missing" | "auth" | "error">("loading");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<DevOpsRiskItem | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    setErrMsg(null);
    try {
      const res = await fetch(`/api/projektplaner/projekte/${projectId}/devops/risks`);
      if (res.status === 401) { setState("auth"); return; }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrMsg(body.detail ?? body.error ?? `HTTP ${res.status}`);
        setState("error");
        return;
      }
      const j = (await res.json()) as ApiResponse;
      if (j.unconfigured) { setState("unconfigured"); return; }
      if (j.wit_missing) { setState("wit_missing"); return; }
      setItems(j.items ?? []);
      setState("ok");
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Laden fehlgeschlagen");
      setState("error");
    }
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  if (state === "loading") {
    return <div className="text-sm text-white/50 py-4">Lade Risks aus Azure DevOps…</div>;
  }
  if (state === "auth") {
    return (
      <div className="rounded border border-yellow-500/40 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-100">
        Bitte erneut bei Microsoft anmelden, um Risks aus Azure DevOps zu laden.
        <a href="/api/auth/signin" className="underline ml-2">Sign in</a>
      </div>
    );
  }
  if (state === "unconfigured") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Verknüpfe das Projekt mit Azure DevOps in den Settings, um Risks anzuzeigen.
      </div>
    );
  }
  if (state === "wit_missing") {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/70">
        Im verknüpften Azure-DevOps-Projekt existiert kein Work Item Type "Risk".
        Setup-Anleitung: <code className="text-blue-300">docs/projektplaner-devops-setup.md</code>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
        Risks konnten nicht geladen werden: {errMsg ?? "unbekannter Fehler"}
        <button type="button" onClick={load} className="ml-3 underline">Erneut laden</button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] px-4 py-3 text-sm text-white/60">
        Noch keine Risks im verknüpften DevOps-Projekt.
      </div>
    );
  }

  return (
    <>
      <div className="rounded border border-[#2d3136] bg-[#1a1d21] overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#0f1216] text-white/60 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-3 py-2 font-medium w-20">P×I</th>
              <th className="text-left px-3 py-2 font-medium">Titel</th>
              <th className="text-left px-3 py-2 font-medium w-40">Owner</th>
              <th className="text-left px-3 py-2 font-medium w-32">State</th>
              <th className="text-left px-3 py-2 font-medium w-32">Identified</th>
              <th className="text-right px-3 py-2 font-medium w-12"></th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const score = riskScore(r.probability, r.impact);
              const stateDot = STATE_DOT[r.state] ?? "bg-white/40";
              return (
                <tr
                  key={r.ado_id}
                  className="border-t border-[#2d3136] hover:bg-white/5 cursor-pointer"
                  onClick={() => setSelected(r)}
                >
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-xs font-mono font-medium ${pixiClass(score)}`}>
                      {shortLevel(r.probability)}×{shortLevel(r.impact)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-white">{r.title}</td>
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{r.owner_display_name ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 text-white/80">
                      <span className={`inline-block w-2 h-2 rounded-full ${stateDot}`} />
                      {r.state}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{r.identified_date ?? "—"}</td>
                  <td className="px-3 py-2 text-right">
                    <a
                      href={r.ado_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-white/40 hover:text-white inline-flex"
                      onClick={(e) => e.stopPropagation()}
                      aria-label="In DevOps öffnen"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <RiskDrawer item={selected} onClose={() => setSelected(null)} />
    </>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add features/projektplaner/components/risks-table.tsx
git commit -m "feat(projektplaner): risks-table — read-only from ADO custom WIT with P×I sort"
```

---

## Task 12: Setup-Doku for ADO Custom WITs

**Files:**
- Create: `docs/projektplaner-devops-setup.md`

- [ ] **Step 1: Write the doc**

```markdown
# Projektplaner — Azure DevOps Custom Work Item Types Setup

Diese Anleitung wird einmal pro ADO-Organization bzw. Process Template
ausgeführt. Vorbedingung: Admin-Zugriff auf die ADO Organization (Permissions
auf "Edit process" benötigt).

Ohne diese Setup-Schritte zeigen die Decisions/Risks-Tabs in jedem
Projektplaner-Detail "Im verknüpften Azure-DevOps-Projekt existiert kein
Work Item Type 'Decision'" / "...Risk".

## 1. Inherited Process anlegen

In Azure DevOps:
1. Organization Settings → Process
2. Auf einen System-Process klicken (z.B. "Agile") → "Create inherited process"
3. Name z.B. `RSM Projektplaner`

## 2. Work Item Type "Decision"

Im neu erstellten Process:
1. Tab "Work item types" → "+ Work item type"
2. Name: `Decision` (genau so geschrieben)
3. Icon: Lightbulb / Color: Blau (Empfehlung)

### States für Decision

Im Tab "States" des Decision-Type:
- States, die existieren, anpassen und ggf. löschen, bis genau diese vier vorhanden sind:

| Wert (Name) | State Category |
|-------------|----------------|
| `Proposed`  | Proposed       |
| `Approved`  | Resolved       |
| `Rejected`  | Removed        |
| `Superseded`| Removed        |

State Category ist ein Pflichtfeld beim Anlegen.

### Custom Field für Decision

Im Tab "Layout" → "+ New field" → "Use an existing field" oder "Create new":
- Name: `Decision Date`
- Reference Name: `Custom.DecisionDate` (wird automatisch generiert; falls anders: in `wit-config.ts` anpassen)
- Type: **Date/Time** (Date-only)
- Pflichtfeld: nein (oder optional als Business Rule "required when state = Approved")
- Auf das Layout ziehen, irgendwo im "Details"-Bereich

## 3. Work Item Type "Risk"

Schritte 1–2 wie für Decision, mit:
- Name: `Risk`
- Icon: Alert / Color: Orange (Empfehlung)

### States für Risk

| Wert (Name)   | State Category |
|---------------|----------------|
| `Open`        | Proposed       |
| `Mitigating`  | In Progress    |
| `Accepted`    | Resolved       |
| `Transferred` | Resolved       |
| `Closed`      | Completed      |

### Custom Fields für Risk

- `Probability`, Reference Name `Custom.Probability`, Type **Picklist (String)**, Werte: `Low` / `Medium` / `High`, Pflicht
- `Impact`, Reference Name `Custom.Impact`, Type **Picklist (String)**, Werte: `Low` / `Medium` / `High`, Pflicht
- `Identified Date`, Reference Name `Custom.IdentifiedDate`, Type **Date/Time** (Date-only), Pflicht
- `Mitigation Plan`, Reference Name `Custom.MitigationPlan`, Type **HTML (Rich Text)**, optional

Auf das Layout ziehen.

## 4. Process auf Projekte anwenden

Für jedes Azure-DevOps-Projekt, das mit einem Nexus-Projektplaner verknüpft
werden soll:
1. Project Settings → Overview → Process → "Change process"
2. Den neu erstellten Inherited Process (z.B. `RSM Projektplaner`) auswählen
3. Bestätigen

Existierende Items bleiben dabei erhalten; neue Item-Types werden verfügbar.

## 5. Verknüpfung in Nexus

Im Projektplaner-Detail:
1. Settings (Zahnrad-Icon) öffnen
2. `DevOps Project Name` setzen (exakter Project-Name aus ADO, case-sensitive)
3. Optional: `DevOps Area Path` setzen (z.B. `<ProjectName>\Web` für sub-area-filter; leer = alle Items im Projekt)
4. Speichern

## 6. Verifikation

1. In Azure DevOps eine Test-Decision anlegen:
   - Type `Decision`, Title z.B. "Test-Decision Setup"
   - State `Approved`, Decision Date heute
2. Ins Nexus-Projektplaner-Detail wechseln → Logs-Tab
3. Decision-Tabelle zeigt die Test-Decision als Zeile
4. Klick auf Zeile → Drawer öffnet → "🔗 In Azure DevOps öffnen" funktioniert
5. Für Risks analog: Test-Risk mit P=Medium, I=High anlegen → P×I-Chip "M×H (6)" erscheint rot

## 7. Reference-Name-Abweichungen

Falls die Reference Names im RSM-Tenant nicht mit dem `Custom.*`-Schema
generiert werden (manche ADO-Tenants nutzen einen Org-Namespace),
folgende Datei anpassen:

```
features/projektplaner/lib/devops/wit-config.ts
```

Dann redeployen.
```

- [ ] **Step 2: Commit**

```bash
git add docs/projektplaner-devops-setup.md
git commit -m "docs(projektplaner): ADO custom WIT setup guide"
```

---

## Task 13: Build sanity

**Files:** none

- [ ] **Step 1: Type-check**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 2: Production build**

```bash
npm run build
```

Expected: build succeeds.

- [ ] **Step 3: Manual smoke against unconfigured project**

Start dev server. Open a Projektplaner-Projekt that has no `devops_project_name`. Logs-Tab → both tables show "Verknüpfe das Projekt mit Azure DevOps in den Settings".

- [ ] **Step 4: Manual smoke against configured project (only if Custom WITs already exist in ADO)**

Open a project with `devops_project_name` set + Custom WITs vorhanden. Tabellen zeigen entweder Items oder Empty-State. Drawer-Klick öffnet Drilldown.

---

## Task 14: Push + PR + Merge + Deploy

**Files:** none

- [ ] **Step 1: Push**

```bash
git push -u origin feature/projektplaner-devops-decisions-risks
```

- [ ] **Step 2: PR**

```bash
gh pr create --title "feat(projektplaner): Decisions/Risks read from Azure DevOps Custom WITs" --body "$(cat <<'EOF'
## Summary
- Decisions + Risks im Projektplaner-Detail lesen ab sofort aus Azure DevOps Custom Work Item Types ("Decision", "Risk")
- Hardcoded WIT-Names + Field Reference Names in `features/projektplaner/lib/devops/wit-config.ts` (leicht anpassbar)
- Read-only-UI mit P×I-Heatmap-Chip, State-Farben, Drilldown-Drawer + Deep-Link nach DevOps
- Alte API-Routes /decisions und /risks → 410 Gone mit Migration-Hinweis
- DB-Tabellen + -Repos bleiben unangetastet (PPT-Generator nutzt sie weiter; Cleanup separater Folge-PR)
- Setup-Doku für ADO Custom WITs: docs/projektplaner-devops-setup.md

Closes #149.

## Voraussetzungen für Live-Test
- [ ] ADO Custom WITs angelegt (siehe docs/projektplaner-devops-setup.md)
- [ ] Test-Projekt mit dem neuen Process verknüpft
- [ ] In Nexus: `devops_project_name` (+ optional `devops_area_path`) auf einem Projekt gesetzt

## Test plan
- [ ] Logs-Tab für Projekt ohne devops_project_name → "Verknüpfe das Projekt..."
- [ ] Logs-Tab für Projekt mit ungültigem devops_project_name → "Im verknüpften Azure-DevOps-Projekt existiert kein WIT 'Decision'"
- [ ] Logs-Tab für korrekt verknüpftes Projekt mit ≥1 Decision/Risk → Tabelle zeigt Einträge sortiert
- [ ] Click auf Zeile → Drawer öffnet read-only mit Description (HTML gerendert)
- [ ] Risk-Drawer zeigt Risk-Description + Mitigation-Plan getrennt
- [ ] "🔗 In Azure DevOps öffnen" öffnet das Item in neuem Tab
- [ ] Alte Routes (curl GET /api/projektplaner/projekte/<id>/decisions) → 410 mit JSON-Hinweis
EOF
)"
```

- [ ] **Step 3: Squash-Merge nach Review**

- [ ] **Step 4: Prod-Deploy**

```bash
gh workflow run deploy.yml -f environment=production
```

Warten auf `success`.

> Keine Migration für PR B nötig.

- [ ] **Step 5: Manuelle E2E auf Prod**

Auf https://rsm-nxs-prd-8r2.azurewebsites.net mit einem Test-Projekt verifizieren (sobald die Custom WITs in ADO angelegt sind).

- [ ] **Step 6: Update Memory + Obsidian**

Beide:
- `MEMORY.md`: neuer Eintrag "Projektplaner Decisions/Risks aus DevOps live auf Prod (PR #X)"
- Obsidian-Projektordner: kurze Notiz mit Setup-Hinweis (Custom WITs müssen einmalig in ADO angelegt werden)

---

## Self-Review

- **Spec coverage**: WIT-Konfig, Auth-Helper, WIQL-Queries, Mapping, beide API-Routes, Tabellen-Umbau, Drawers, Empty/Error-States, alte Routes 410-Gone, Setup-Doku, PR-Workflow. ✓
- **Placeholder scan**: keine TBDs/TODOs/"später".
- **Type consistency**: `DevOpsDecisionItem`/`DevOpsRiskItem`/`RiskLevel`/`riskScore`/`pixiClass`/`shortLevel` durchgehend konsistent zwischen Tabellen, Drawers und Lib.
- **Acknowledged limitations**:
  - PPT-Generator nutzt weiter DB-Decisions/Risks (separater Folge-PR ändert das, nicht jetzt)
  - HTML-Description aus ADO wird `dangerouslySetInnerHTML` ohne Sanitizer eingebunden — vertretbar, da der ADO-Tenant intern ist; falls extern: DOMPurify nachträglich
  - `AzureDevOpsService.fetch` ist privat; einmaliger Cast in `decisions-risks-client.ts` dokumentiert
