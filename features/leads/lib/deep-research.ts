import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { getModelFor } from "@/shared/config/defaults";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";
import { TileAiDisabledError } from "@/shared/lib/ai/errors";
import type { LeadDetail } from "./types";

const SYSTEM_PROMPT_EXTRACT = `You are a B2B sales researcher for RSM Ebner Stolz, a German audit/consulting firm focused on Microsoft Dynamics 365 Business Central (ERP) projects for German mid-market companies.

Analyze the provided web research snippets about a prospective company and extract structured intelligence.

Output STRICTLY the following JSON shape (no markdown, no prose, no code fences):
{
  "firma": {
    "branche": string | null,
    "mitarbeiter": string | null,
    "umsatz_range": string | null,
    "hq": string | null,
    "internationalitaet": string | null
  },
  "erp_status": {
    "vermuteter_vendor": string | null,
    "signale": string[],
    "digitalisierungsgrad": "niedrig" | "mittel" | "hoch" | null
  },
  "rsm_opportunity": {
    "angle": [{ "thema": string, "begruendung": string, "referenz_aus_rsm_services": string | null }],
    "risiken": string[],
    "naechste_schritte": string[]
  },
  "sources": [{ "url": string, "title": string }]
}

Rules:
- branche: short German label (e.g. "Maschinenbau", "Automotive-Zulieferer")
- mitarbeiter: range as "1-50", "50-200", "200-500", "500-1000", "1000-5000", "5000+", or null
- umsatz_range: "<10 Mio €", "10-50 Mio €", "50-250 Mio €", "250 Mio-1 Mrd €", ">1 Mrd €", or null
- vermuteter_vendor: "SAP", "Microsoft Dynamics 365 BC", "Microsoft Dynamics NAV", "Sage", "Infor", "Oracle", "Proprietär", "Unbekannt"
- signale: any concrete hints from sources (e.g. "Stellenausschreibung für SAP-Administrator", "Pressemitteilung zu ERP-Einführung 2024")
- digitalisierungsgrad: based on signals — null if not enough data
- angle: 2-3 concrete sales angles RSM could pursue (e.g. "BC-Modernisierung nach Navision-EOL"); referenz_aus_rsm_services can be null
- risiken: bedenken/Bedenken für Akquise (z.B. "bereits SAP-Haus — hohe Wechselhürde")
- naechste_schritte: 2-3 konkrete nächste Aktivitäten für den Vertriebler
- sources: ALL the URLs you actually referenced

NEVER fabricate. If unknown, set null or empty array.
Output VALID JSON only.`;

const SYSTEM_PROMPT_NARRATIVE = `You are a B2B sales researcher for RSM Ebner Stolz.

Given structured research facts about a prospective client and the original web sources, write a crisp 1-2 page sales-research briefing in German Markdown. The reader is a sales colleague preparing a first call.

Structure (use Markdown headings):

## Unternehmen
2-4 Sätze: was macht die Firma, Größe, Branche, Markt.

## IT- und ERP-Landschaft
Was wissen wir oder vermuten wir über die aktuelle Systemlandschaft? Konkrete Signale zitieren mit Inline-Quellen wie [Quelle](URL).

## RSM-Opportunity
Welche konkreten Angles sollten wir spielen? Warum? (3-5 Sätze pro Angle.)

## Risiken & Hürden
Kurze Aufzählung, bullet-points.

## Nächste Schritte
Konkrete Vorschläge für den Erstkontakt, bullet-points.

Regeln:
- Nur Fakten aus den Quellen/Structured-Data nutzen. Nicht halluzinieren.
- Inline-Quellenlinks als \`[Titel](URL)\` wo sinnvoll.
- Kein Markdown-Code-Fence um das ganze Dokument, nur die Sektionen.
- Sprache: Deutsch, sachlich, keine Floskeln.`;

export type DeepResearchPayload = {
    firma: {
        branche: string | null;
        mitarbeiter: string | null;
        umsatz_range: string | null;
        hq: string | null;
        internationalitaet: string | null;
    };
    erp_status: {
        vermuteter_vendor: string | null;
        signale: string[];
        digitalisierungsgrad: "niedrig" | "mittel" | "hoch" | null;
    };
    rsm_opportunity: {
        angle: Array<{ thema: string; begruendung: string; referenz_aus_rsm_services: string | null }>;
        risiken: string[];
        naechste_schritte: string[];
    };
    sources: Array<{ url: string; title: string }>;
};

export type DeepResearchResult = {
    structured: DeepResearchPayload;
    narrative_md: string;
    model: string;
};

async function webSearchRaw(query: string, count: number = 6): Promise<string> {
    const braveKey = process.env.BRAVE_SEARCH_API_KEY;
    if (braveKey) {
        const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.min(count, 10)}`;
        const res = await fetch(url, {
            headers: { "X-Subscription-Token": braveKey, "Accept": "application/json" },
        });
        if (!res.ok) throw new Error(`Brave search failed: ${res.status}`);
        const data = await res.json();
        const results = (data.web?.results ?? []) as Array<{ title: string; url: string; description: string }>;
        return results.slice(0, count)
            .map(r => `- ${r.title} (${r.url}): ${r.description}`)
            .join("\n");
    }
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
        headers: { "Accept": "text/plain" },
    });
    if (!res.ok) throw new Error(`Jina search failed: ${res.status}`);
    const text = await res.text();
    return text.slice(0, 4000);
}

export async function deepResearchLead(
    lead: Pick<LeadDetail, "company_name" | "website" | "industry" | "notes_md" | "contacts">,
    modelId: string = getModelFor('leads')
): Promise<DeepResearchResult> {
    const tileCfg = await resolveTileAiConfig('leads');
    if (!tileCfg.enabled) throw new TileAiDisabledError('leads');
    const effectiveModel = tileCfg.modelIsExplicit ? tileCfg.model : modelId;
    // Note: leads has TWO prompts (extract + narrative). When admin sets a single
    // tile prompt, we use it for the structured-extraction step (the more
    // sensitive of the two). Narrative keeps its dedicated default prompt.
    const effectiveExtractPrompt = tileCfg.systemPrompt ?? SYSTEM_PROMPT_EXTRACT;

    const { company_name, website, industry, notes_md, contacts } = lead;
    const host = website ? new URL(website).hostname : null;

    // Step 1: Multi-query web search — each captures a different angle.
    const queries = [
        `${company_name} ${host ?? ""} Unternehmensprofil Branche Mitarbeiter Standort`,
        `${company_name} ERP SAP Navision "Business Central" Dynamics`,
        `${company_name} Digitalisierung IT-Landschaft Systemlandschaft`,
        `${company_name} news 2025 2026`,
    ];
    const snippetBlocks: string[] = [];
    for (let i = 0; i < queries.length; i++) {
        try {
            const block = await webSearchRaw(queries[i], 5);
            if (block.trim()) snippetBlocks.push(`### Query ${i + 1}: ${queries[i]}\n${block}`);
        } catch (err) {
            snippetBlocks.push(`### Query ${i + 1}: (failed) ${queries[i]}`);
        }
    }
    const allSnippets = snippetBlocks.join("\n\n");

    // Step 2: Structured extraction.
    const contactsStr = contacts.length > 0
        ? `Bekannte Kontakte: ${contacts.slice(0, 5).map(c => `${c.name}${c.role ? " (" + c.role + ")" : ""}`).join(", ")}`
        : "Keine bekannten Kontakte";
    const notesStr = notes_md?.trim() ? `Interne Notizen:\n${notes_md.slice(0, 2000)}` : "Keine internen Notizen vorhanden";

    const extractPrompt = `Company: ${company_name}
${website ? "Website: " + website : ""}
${industry ? "Branche (gelabelt): " + industry : ""}

${contactsStr}
${notesStr}

Web search results:
${allSnippets || "(keine Ergebnisse)"}

Extrahiere die strukturierten Daten.`;

    const structuredRaw = await generateCompletion(
        effectiveModel,
        [{ role: "user", content: extractPrompt }],
        effectiveExtractPrompt,
        "json_object",
        tileCfg.temperature,
    );
    let structured: DeepResearchPayload;
    try {
        structured = JSON.parse(structuredRaw);
    } catch {
        throw new Error(`Structured extraction returned invalid JSON: ${structuredRaw.slice(0, 300)}`);
    }

    // Step 3: Narrative generation (uses structured + raw snippets).
    const narrativePrompt = `Unternehmen: ${company_name}
${website ? "Website: " + website : ""}

Strukturierte Research-Daten:
${JSON.stringify(structured, null, 2)}

Rohe Web-Quellen (zitiere inline):
${allSnippets.slice(0, 6000)}

Schreibe das Sales-Research-Briefing.`;

    const narrative_md = await generateCompletion(
        effectiveModel,
        [{ role: "user", content: narrativePrompt }],
        SYSTEM_PROMPT_NARRATIVE,
        "text",
        tileCfg.temperature,
    );

    return {
        structured: normalize(structured),
        narrative_md: String(narrative_md ?? "").trim(),
        model: modelId,
    };
}

function normalize(p: Partial<DeepResearchPayload>): DeepResearchPayload {
    return {
        firma: {
            branche: p.firma?.branche ?? null,
            mitarbeiter: p.firma?.mitarbeiter ?? null,
            umsatz_range: p.firma?.umsatz_range ?? null,
            hq: p.firma?.hq ?? null,
            internationalitaet: p.firma?.internationalitaet ?? null,
        },
        erp_status: {
            vermuteter_vendor: p.erp_status?.vermuteter_vendor ?? null,
            signale: Array.isArray(p.erp_status?.signale) ? p.erp_status.signale : [],
            digitalisierungsgrad: p.erp_status?.digitalisierungsgrad ?? null,
        },
        rsm_opportunity: {
            angle: Array.isArray(p.rsm_opportunity?.angle) ? p.rsm_opportunity.angle : [],
            risiken: Array.isArray(p.rsm_opportunity?.risiken) ? p.rsm_opportunity.risiken : [],
            naechste_schritte: Array.isArray(p.rsm_opportunity?.naechste_schritte) ? p.rsm_opportunity.naechste_schritte : [],
        },
        sources: Array.isArray(p.sources) ? p.sources : [],
    };
}
