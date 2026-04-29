import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { getModelFor } from "@/shared/config/defaults";
import { resolveTileAiConfig } from "@/shared/lib/ai/tile-ai-config";
import { TileAiDisabledError } from "@/shared/lib/ai/errors";

const SYSTEM_PROMPT = `You are a B2B sales researcher for RSM Ebner Stolz, a German audit/consulting firm.
Your job: extract structured company facts from web search results.

Output STRICTLY the following JSON shape (no markdown, no prose, no code fences):
{
  "industry": string | null,
  "employee_range": string | null,
  "country": string | null,
  "hq_city": string | null,
  "website": string | null,
  "confidence": number,
  "sources": [{ "url": string, "title": string }]
}

Field rules:
- industry: short German label, e.g. "Maschinenbau", "Automotive Zulieferer", "Software-Dienstleister"
- employee_range: one of "1-50", "50-200", "200-500", "500-1000", "1000-5000", "5000+"
- country: "Deutschland" | "Österreich" | "Schweiz" | other country in German; null if unknown
- hq_city: city name; null if unknown
- website: official website URL with protocol; null if unknown
- confidence: 0..1 (1.0 = direct hits in sources, 0.5 = inferred, <0.3 = weak)
- sources: array of the referenced URLs and titles you used

Rules:
- If a field is uncertain or missing from the sources, set it to null. NEVER fabricate.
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

async function webSearchRaw(query: string, count: number = 8): Promise<string> {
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
    // Jina fallback (free, returns markdown-ish text)
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
        headers: { "Accept": "text/plain" },
    });
    if (!res.ok) throw new Error(`Jina search failed: ${res.status}`);
    const text = await res.text();
    return text.slice(0, 8000);
}

export async function enrichCompany(
    companyName: string,
    currentWebsite: string | null = null,
    modelId: string = getModelFor('leads')
): Promise<EnrichmentPayload> {
    const tileCfg = await resolveTileAiConfig('leads');
    if (!tileCfg.enabled) throw new TileAiDisabledError('leads');
    const effectiveModel = tileCfg.modelIsExplicit ? tileCfg.model : modelId;
    const effectivePrompt = tileCfg.systemPrompt ?? SYSTEM_PROMPT;

    // Step 1: Web search — keep query short and specific.
    const query = currentWebsite
        ? `${companyName} ${new URL(currentWebsite).hostname} Branche Mitarbeiter`
        : `${companyName} Firma Branche Mitarbeiter Deutschland`;
    let snippets: string;
    try {
        snippets = await webSearchRaw(query, 8);
    } catch (err) {
        snippets = "(web search failed — rely on general knowledge)";
    }

    // Step 2: Azure Foundry structured extraction.
    const userPrompt = `Company: ${companyName}
${currentWebsite ? "Known website: " + currentWebsite : ""}

Web search results:
${snippets || "(no results)"}

Extract the structured data as specified.`;

    const raw = await generateCompletion(
        effectiveModel,
        [{ role: "user", content: userPrompt }],
        effectivePrompt,
        "json_object",
        tileCfg.temperature,
    );

    // Parse LLM output. Azure/OpenAI with response_format=json_object returns valid JSON.
    let parsed: Partial<EnrichmentPayload>;
    try {
        parsed = JSON.parse(raw);
    } catch (err) {
        throw new Error(`Foundry returned invalid JSON: ${raw.slice(0, 200)}`);
    }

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
