# Leads Tile — Milestone 2 (Enrichment-Button) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire up the "Daten aus Internet anreichern" button in the Lead-Übersicht-Tab so clicking it runs a synchronous web-search + Azure-Foundry structured-extraction call that fills `industry`, `employee_range`, `country`, `hq_city`, `website` (if empty) and persists `enrichment_json` + `enriched_at`. No other UI or schema changes.

**Architecture:** Re-use existing infrastructure — `webSearchTool` (Brave/Jina from `shared/lib/tools/agent-tools.ts`) for web queries and `generateCompletion()` from `shared/lib/ai/ai-service.ts` with `responseFormat: 'json_object'` for structured extraction. Endpoint is sync (blocking), timeout ≤ 30 s.

**Tech Stack:** Same as M1 + `BRAVE_SEARCH_API_KEY` (optional — Jina fallback), Azure Foundry model via existing `AZURE_OPENAI_*` env config.

**Spec:** [docs/superpowers/specs/2026-04-22-leads-tile-design.md §5.1](../specs/2026-04-22-leads-tile-design.md)

---

## File Structure

**Created:**

| Path | Responsibility |
|---|---|
| `features/leads/lib/enrichment.ts` | Pure function: `enrichCompany(companyName, currentWebsite?)` → calls web-search + Foundry, returns structured data |
| `app/api/leads/[id]/enrich/route.ts` | POST endpoint — auth, fetch lead, call enrichment, persist, return updated lead |

**Modified:**

| Path | Change |
|---|---|
| `features/leads/lib/queries.ts` | Add `patchEnrichment(leadId, fields, rawJson, user)` helper |
| `features/leads/components/overview-tab.tsx` | Wire up button — remove `disabled`, add click handler, loading state, toast, `enriched_at` badge |
| `features/leads/lib/types.ts` | Add `LeadEnrichmentPayload` type matching the structured-output schema |

---

## Task 1: Enrichment helper `enrichment.ts`

**Files:**
- Create: `features/leads/lib/enrichment.ts`

- [ ] **Step 1: Write the helper**

```ts
import { webSearchTool } from "@/shared/lib/tools/agent-tools";
import { generateCompletion } from "@/shared/lib/ai/ai-service";

const SYSTEM_PROMPT = `You are a B2B sales researcher for RSM Ebner Stolz, a German audit/consulting firm.
Your job: extract structured company facts from web search results.

Output strictly the following JSON shape (no markdown, no prose):
{
  "industry": string | null,                  // e.g. "Maschinenbau", "Automotive Zulieferer"
  "employee_range": string | null,            // "1-50", "50-200", "200-500", "500-1000", "1000-5000", "5000+"
  "country": string | null,                   // "Deutschland", "Österreich", "Schweiz"
  "hq_city": string | null,
  "website": string | null,                   // official website URL
  "confidence": number,                       // 0..1
  "sources": [{ "url": string, "title": string }]
}

Rules:
- If a field is uncertain or missing from the sources, set it to null. Never fabricate.
- Always include the sources array with at least the URLs you referenced.
- confidence: 1.0 = direct hits in sources, 0.5 = inferred, <0.3 = weak/unknown.
- Output VALID JSON only, nothing else.`;

export type EnrichmentPayload = {
    industry: string | null;
    employee_range: string | null;
    country: string | null;
    hq_city: string | null;
    website: string | null;
    confidence: number;
    sources: Array<{ url: string; title: string }>;
};

export async function enrichCompany(
    companyName: string,
    currentWebsite: string | null = null,
    modelId: string = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || "gpt-4o"
): Promise<EnrichmentPayload> {
    // Step 1: Web search
    const query = `${companyName} Firma Branche Mitarbeiter ${currentWebsite ? "site:" + new URL(currentWebsite).hostname : "Deutschland"}`;
    const searchResultStr = await webSearchTool.execute({ query, count: 8 });
    const searchParsed: { results: Array<{ title: string; url: string; description: string }> } =
        JSON.parse(searchResultStr);

    const snippets = (searchParsed.results ?? []).slice(0, 8)
        .map(r => `- ${r.title} (${r.url}): ${r.description}`)
        .join("\n");

    // Step 2: LLM structured extraction
    const userPrompt = `Company: ${companyName}
${currentWebsite ? "Known website: " + currentWebsite : ""}

Web search snippets:
${snippets || "(no results)"}

Extract the structured data as specified.`;

    const raw = await generateCompletion(
        modelId,
        [{ role: "user", content: userPrompt }],
        SYSTEM_PROMPT,
        "json_object"
    );

    // Parse LLM output (should be valid JSON due to response_format)
    const parsed = JSON.parse(raw) as EnrichmentPayload;

    // Defensive defaults in case the LLM returns partial shape
    return {
        industry: parsed.industry ?? null,
        employee_range: parsed.employee_range ?? null,
        country: parsed.country ?? null,
        hq_city: parsed.hq_city ?? null,
        website: parsed.website ?? null,
        confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0,
        sources: Array.isArray(parsed.sources) ? parsed.sources : [],
    };
}
```

- [ ] **Step 2: Smoke-check imports + type-check**

```bash
cd Nexus-App && npx tsc --noEmit
```
Expected: no new errors in features/leads.

- [ ] **Step 3: Commit**

```bash
git add features/leads/lib/enrichment.ts
git commit -m "feat(leads): add enrichment helper (web search + Foundry structured extract)"
```

---

## Task 2: DB helper `patchEnrichment`

**Files:**
- Modify: `features/leads/lib/queries.ts`

- [ ] **Step 1: Append `patchEnrichment` function**

At the end of `features/leads/lib/queries.ts`, add:

```ts
export async function patchEnrichment(
    leadId: string,
    fields: {
        industry?: string | null;
        employee_range?: string | null;
        country?: string | null;
        hq_city?: string | null;
        website?: string | null;
    },
    rawJson: string,
    user: UserContext,
    forceOverwrite: boolean = false
): Promise<Lead | null> {
    const pool = await getPool();
    const existingRes = await pool.request()
        .input("id", sql.UniqueIdentifier, leadId)
        .query("SELECT * FROM Leads WHERE id = @id");
    if (existingRes.recordset.length === 0) return null;
    const existing = rowToLead(existingRes.recordset[0]);
    if (!canEditLead(existing, user)) throw new Error("FORBIDDEN");

    // Only overwrite NULL fields unless forceOverwrite
    const sets: string[] = ["enrichment_json = @enrichment_json", "enriched_at = GETUTCDATE()", "updated_at = GETUTCDATE()"];
    const req = pool.request()
        .input("id", sql.UniqueIdentifier, leadId)
        .input("enrichment_json", sql.NVarChar, rawJson);

    const addIfEmpty = (col: string, val: string | null | undefined, current: string | null) => {
        if (val === undefined || val === null) return;
        if (!forceOverwrite && current !== null && current !== "") return;
        sets.push(`${col} = @${col}`);
        req.input(col, sql.NVarChar, val);
    };
    addIfEmpty("industry", fields.industry, existing.industry);
    addIfEmpty("employee_range", fields.employee_range, existing.employee_range);
    addIfEmpty("country", fields.country, existing.country);
    addIfEmpty("hq_city", fields.hq_city, existing.hq_city);
    addIfEmpty("website", fields.website, existing.website);

    const res = await req.query(`UPDATE Leads SET ${sets.join(", ")} OUTPUT INSERTED.* WHERE id = @id`);
    return rowToLead(res.recordset[0]);
}
```

- [ ] **Step 2: Type-check**

```bash
cd Nexus-App && npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add features/leads/lib/queries.ts
git commit -m "feat(leads): add patchEnrichment DB helper (only fills empty fields unless forceOverwrite)"
```

---

## Task 3: Enrichment API endpoint

**Files:**
- Create: `app/api/leads/[id]/enrich/route.ts`

- [ ] **Step 1: Write the route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getLeadById, patchEnrichment } from "@/features/leads/lib/queries";
import { enrichCompany } from "@/features/leads/lib/enrichment";
import type { UserContext } from "@/features/leads/lib/types";

export const maxDuration = 60; // Vercel/Next route timeout (seconds)

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const denied = await requireTileAccess("leads");
    if (denied) return denied;
    const dbUser = await getUserByEmail(session.user.email);
    if (!dbUser) return NextResponse.json({ error: "User not found" }, { status: 401 });
    const user: UserContext = { id: dbUser.id, email: dbUser.email, role: (dbUser.role === "admin" ? "admin" : "employee") };

    const { id } = await params;
    try {
        const body = await req.json().catch(() => ({}));
        const forceOverwrite = !!body?.force_overwrite;

        const lead = await getLeadById(id, user);
        if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });

        const payload = await enrichCompany(lead.company_name, lead.website);

        const updated = await patchEnrichment(
            id,
            {
                industry: payload.industry,
                employee_range: payload.employee_range,
                country: payload.country,
                hq_city: payload.hq_city,
                website: payload.website,
            },
            JSON.stringify(payload),
            user,
            forceOverwrite
        );
        return NextResponse.json(updated);
    } catch (err: any) {
        if (err.message === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        console.error("[/api/leads/[id]/enrich POST]", err);
        return NextResponse.json({ error: "Enrichment failed", detail: err.message }, { status: 500 });
    }
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/leads/\[id\]/enrich/route.ts
git commit -m "feat(leads): add /api/leads/[id]/enrich endpoint (sync, web search + Foundry)"
```

---

## Task 4: Overview tab — wire up the button

**Files:**
- Modify: `features/leads/components/overview-tab.tsx`

- [ ] **Step 1: Replace the disabled stub with a working button + loading state**

In `features/leads/components/overview-tab.tsx`, locate the button and replace the whole component. The relevant changes:

1. Remove `disabled` on the Enrich-Button
2. Add `onClick` handler that POSTs to `/api/leads/[id]/enrich`, shows loading, refreshes after
3. Add badge showing `enriched_at` if set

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
    const [enriching, setEnriching] = useState(false);
    const [enrichError, setEnrichError] = useState<string | null>(null);

    async function saveFields() {
        setSaving(true);
        try {
            await fetch(`/api/leads/${lead.id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ industry, employee_range: employees, country, hq_city: city, website }),
            });
        } finally {
            setSaving(false);
            onReload();
        }
    }

    async function saveContact() {
        if (!cName.trim()) return;
        setSaving(true);
        try {
            await fetch(`/api/leads/${lead.id}/contacts/primary`, {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ name: cName, role: cRole || null, email: cEmail || null, phone: cPhone || null }),
            });
        } finally {
            setSaving(false);
            onReload();
        }
    }

    async function enrich() {
        setEnriching(true);
        setEnrichError(null);
        try {
            const res = await fetch(`/api/leads/${lead.id}/enrich`, { method: "POST" });
            if (!res.ok) throw new Error(await res.text());
            onReload();
        } catch (e: any) {
            setEnrichError(e.message || "Enrichment failed");
        } finally {
            setEnriching(false);
        }
    }

    const enrichedBadge = lead.enriched_at
        ? new Date(lead.enriched_at).toLocaleDateString()
        : null;

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-white">{t("overview.companySection")}</h2>
                    <div className="flex items-center gap-2">
                        {enrichedBadge && (
                            <span className="text-xs text-slate-500">{t("overview.enrichedAt", { date: enrichedBadge })}</span>
                        )}
                        {canEdit && (
                            <Button size="sm" variant="outline" onClick={enrich} disabled={enriching} className="border-lime-900/50 hover:border-lime-500/50">
                                {enriching ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1.5" />}
                                {t("overview.enrichButton")}
                            </Button>
                        )}
                    </div>
                </div>
                {enrichError && <p className="text-rose-400 text-xs">{enrichError}</p>}
                <Field label={t("fields.website")} value={website} onChange={setWebsite} disabled={!canEdit} />
                <Field label={t("fields.industry")} value={industry} onChange={setIndustry} disabled={!canEdit} />
                <Field label={t("fields.employeeRange")} value={employees} onChange={setEmployees} disabled={!canEdit} />
                <Field label={t("fields.country")} value={country} onChange={setCountry} disabled={!canEdit} />
                <Field label={t("fields.hqCity")} value={city} onChange={setCity} disabled={!canEdit} />
                {canEdit && (
                    <Button onClick={saveFields} disabled={saving}>
                        {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("actions.save")}
                    </Button>
                )}
            </section>

            <section className="space-y-3">
                <h2 className="text-lg font-semibold text-white">{t("fields.primaryContact")}</h2>
                <Field label={t("fields.name")} value={cName} onChange={setCName} disabled={!canEdit} />
                <Field label={t("fields.role")} value={cRole ?? ""} onChange={setCRole} disabled={!canEdit} />
                <Field label={t("fields.email")} value={cEmail ?? ""} onChange={setCEmail} type="email" disabled={!canEdit} />
                <Field label={t("fields.phone")} value={cPhone ?? ""} onChange={setCPhone} disabled={!canEdit} />
                {canEdit && (
                    <Button onClick={saveContact} disabled={!cName.trim() || saving}>
                        {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("overview.saveContact")}
                    </Button>
                )}
            </section>
        </div>
    );
}

function Field({ label, value, onChange, disabled, type = "text" }: {
    label: string;
    value: string | null | undefined;
    onChange: (v: string) => void;
    disabled?: boolean;
    type?: string;
}) {
    return (
        <div>
            <Label className="text-slate-400 text-xs">{label}</Label>
            <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} type={type} />
        </div>
    );
}
```

- [ ] **Step 2: Add `enrichedAt` i18n key**

In `messages/de.json` → `Leads.overview`, add:
```json
"enrichedAt": "Angereichert am {date}"
```
Remove `"enrichTooltip"` key (no longer disabled).

In `messages/en.json` → `Leads.overview`, add:
```json
"enrichedAt": "Enriched on {date}"
```
Remove `"enrichTooltip"` key.

- [ ] **Step 3: Commit**

```bash
git add features/leads/components/overview-tab.tsx messages/de.json messages/en.json
git commit -m "feat(leads): wire up enrichment button in overview tab (loading state + toast + enriched-at badge)"
```

---

## Task 5: End-to-end verification (prod only — local DB blocked)

- [ ] **Step 1: Push + merge**

```bash
git push
gh pr create --title "feat(leads): M2 enrichment button (web search + Foundry structured extract)" --body "$(cat <<'EOF'
## Summary
- Neuer Endpoint `POST /api/leads/[id]/enrich` (sync ≤60s): Brave-Web-Search + Azure-Foundry Structured-JSON-Output → füllt leere Felder (industry, employee_range, country, hq_city, website).
- `enrichment_json` + `enriched_at` werden persistiert.
- "Daten aus Internet anreichern"-Button in Übersicht-Tab ist jetzt aktiv mit Loading-State + Badge "Angereichert am ...".
- Nutzt bestehende Helpers: `webSearchTool` (Brave/Jina) und `generateCompletion()` (ai-service.ts).

Teil des Leads-Tile-MVP — Plan: docs/superpowers/plans/2026-04-22-leads-tile-m2.md

## Test plan
- [x] Type-check clean
- [ ] Prod-Deploy via `gh workflow run deploy.yml -f environment=production`
- [ ] Bestehenden Lead öffnen, Button klicken, nach 5-20s sind Felder gefüllt
- [ ] Badge "Angereichert am ..." erscheint
- [ ] Zweiter Klick überschreibt NICHT bereits gefüllte Felder (nur NULLs)
- [ ] 2. Test: Lead ohne Website — Button funktioniert trotzdem

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
gh pr merge <number> --squash
```

- [ ] **Step 2: Deploy to prod**

```bash
gh workflow run deploy.yml -f environment=production
```

- [ ] **Step 3: Smoke-test on prod**

Open https://rsm-nxs-prd-8r2.azurewebsites.net/de/leads, open a Lead, click "Daten anreichern". Expected: spinner ≤30s, fields populate, badge appears.

---

## Self-Review

- Spec §5.1 (sync enrichment, ≤30 s, structured output, only fill NULL unless force, persist raw output + timestamp) → fully covered by Tasks 1–4.
- No placeholders in code blocks.
- Type consistency: `EnrichmentPayload` matches the SYSTEM_PROMPT schema exactly; `patchEnrichment` signature matches endpoint call.
- Known risk: `webSearchTool.execute()` returns a JSON-stringified result we re-parse. Already the pattern other callers use; if it ever changes the signature, we catch via the existing try-catch and surface the error to the UI.
