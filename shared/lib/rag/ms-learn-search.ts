/**
 * Microsoft Learn Search — fetches relevant articles from learn.microsoft.com
 * for inclusion in Claude prompts.
 *
 * Uses the public Microsoft Docs Search API (no auth required).
 * Focused on Business Central / AL topics by default.
 */

export interface MsLearnHit {
    title: string;
    url: string;
    description: string;
    lastUpdated?: string;
}

const MS_DOCS_SEARCH_API = "https://learn.microsoft.com/api/search";

/**
 * Search Microsoft Learn for relevant articles.
 * Scope defaults to Business Central / Dynamics.
 */
export async function searchMsLearn(query: string, options: {
    topK?: number;
    locale?: string;
    scope?: string;
} = {}): Promise<MsLearnHit[]> {
    const { topK = 3, locale = "en-us", scope = "Dynamics 365 Business Central" } = options;

    if (!query || query.length < 3) return [];

    try {
        const url = new URL(MS_DOCS_SEARCH_API);
        url.searchParams.set("search", query.substring(0, 500));
        url.searchParams.set("locale", locale);
        url.searchParams.set("scope", scope);
        url.searchParams.set("$top", String(topK));
        url.searchParams.set("facet", "category");

        const res = await fetch(url.toString(), {
            headers: { "Accept": "application/json" },
            signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) {
            console.warn(`[msLearn] search returned ${res.status}`);
            return [];
        }

        const data: any = await res.json();
        const results = data.results || [];

        return results.slice(0, topK).map((r: any) => ({
            title: r.title || "",
            url: r.url || "",
            description: (r.description || "").substring(0, 500),
            lastUpdated: r.lastUpdatedDate,
        }));
    } catch (err: any) {
        console.warn("[msLearn] search failed:", err.message);
        return [];
    }
}

/**
 * Format hits as Markdown for inclusion in a Claude prompt.
 */
export function formatMsLearnContext(hits: MsLearnHit[]): string {
    if (hits.length === 0) return "";

    const parts: string[] = [];
    parts.push(`\n## Relevante Microsoft Learn Artikel\n`);
    parts.push(`**Referenz-Material aus der offiziellen MS-Dokumentation.** Du kannst diese URLs zitieren wenn du etwas standardmäßig empfiehlst.\n`);

    for (const hit of hits) {
        parts.push(`\n### [${hit.title}](${hit.url})`);
        if (hit.lastUpdated) parts.push(`_Aktualisiert: ${hit.lastUpdated}_`);
        parts.push(`\n${hit.description}\n`);
    }

    return parts.join("\n");
}

/**
 * Convenience: search + format in one call.
 */
export async function searchAndFormatMsLearn(query: string, topK: number = 3): Promise<string> {
    const hits = await searchMsLearn(query, { topK });
    return formatMsLearnContext(hits);
}
