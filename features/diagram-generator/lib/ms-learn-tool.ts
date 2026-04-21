import { tool, zodSchema } from "ai";
import { z } from "zod";

/**
 * Public Microsoft Learn search + fetch tool.
 *
 * Calls learn.microsoft.com's public search endpoint (no auth needed). Returns
 * top N results with title, URL, and short description — enough context for
 * the AI to ground a BC / Dynamics / Azure / Power Platform / Visio diagram
 * in official documentation.
 *
 * This is a pragmatic stand-in for a full Microsoft Learn MCP client. The
 * shape matches what an MCP `microsoft_docs_search` tool would return, so we
 * can upgrade later without changing the AI contract.
 */

const searchSchema = z.object({
    query: z.string().min(3).describe(
        'Search query — use full English terms, e.g. "purchase order approval workflow Business Central" or "sales quote to invoice Dynamics 365".',
    ),
    scope: z
        .enum(["business-central", "dynamics-365", "azure", "power-platform", "visio", "office", "general"])
        .optional()
        .describe("Optional product scope to narrow search. Default: general (all MS Learn)."),
});

const fetchSchema = z.object({
    url: z.string().url().describe("A learn.microsoft.com URL previously returned by searchMicrosoftLearn."),
});

interface MsLearnSearchResult {
    title?: string;
    url?: string;
    description?: string;
    displayUrl?: string;
}

export const msLearnSearchTool = tool({
    description:
        "Search Microsoft Learn (learn.microsoft.com) for authoritative documentation on Microsoft products — Business Central, Dynamics 365, Azure, Power Platform, Visio, Office. Returns the top 5 relevant articles with title, URL and excerpt. Call this BEFORE generating a Mermaid diagram for any Microsoft product process so the diagram reflects official terminology and steps.",
    inputSchema: zodSchema(searchSchema),
    execute: async ({ query, scope }: z.infer<typeof searchSchema>) => {
        const params = new URLSearchParams({
            search: query,
            locale: "en-us",
            $top: "5",
        });
        // Narrow by product using the `products` facet filter
        const productFilter: Record<string, string> = {
            "business-central": "dynamics-365-business-central",
            "dynamics-365": "dynamics-365",
            azure: "azure",
            "power-platform": "power-platform",
            visio: "visio",
            office: "microsoft-365",
        };
        if (scope && productFilter[scope]) {
            params.set("products", productFilter[scope]);
        }

        const url = `https://learn.microsoft.com/api/search?${params.toString()}`;
        try {
            const res = await fetch(url, {
                headers: { Accept: "application/json", "User-Agent": "RSM-Nexus-DiagramGenerator/1.0" },
                signal: AbortSignal.timeout(8000),
            });
            if (!res.ok) {
                return JSON.stringify({
                    error: `MS Learn search failed with status ${res.status}`,
                    query,
                });
            }
            const data = (await res.json()) as { results?: MsLearnSearchResult[] };
            const top = (data.results ?? []).slice(0, 5).map((r) => ({
                title: r.title ?? "(ohne Titel)",
                url: r.url ?? "",
                description: (r.description ?? "").slice(0, 500),
            }));
            return JSON.stringify({ query, scope: scope ?? "general", results: top });
        } catch (e) {
            return JSON.stringify({
                error: `Netzwerkfehler bei MS Learn: ${(e as Error).message}`,
                query,
            });
        }
    },
});

export const msLearnFetchTool = tool({
    description:
        "Fetch the main text content of a specific learn.microsoft.com page. Use this after searchMicrosoftLearn to read a promising article in detail before creating the diagram. Returns up to 8000 chars of cleaned Markdown/text.",
    inputSchema: zodSchema(fetchSchema),
    execute: async ({ url }: z.infer<typeof fetchSchema>) => {
        if (!/^https?:\/\/learn\.microsoft\.com\//i.test(url)) {
            return JSON.stringify({ error: "Only learn.microsoft.com URLs are allowed." });
        }
        try {
            const res = await fetch(`https://r.jina.ai/${url}`, {
                headers: {
                    Accept: "text/plain",
                    "X-Return-Format": "markdown",
                    "User-Agent": "RSM-Nexus-DiagramGenerator/1.0",
                },
                signal: AbortSignal.timeout(12000),
            });
            if (!res.ok) {
                return JSON.stringify({ error: `Fetch failed with status ${res.status}`, url });
            }
            const text = await res.text();
            return JSON.stringify({ url, content: text.slice(0, 8000) });
        } catch (e) {
            return JSON.stringify({ error: `Netzwerkfehler beim Abruf: ${(e as Error).message}`, url });
        }
    },
});

export const msLearnTools = {
    searchMicrosoftLearn: msLearnSearchTool,
    fetchMicrosoftLearn: msLearnFetchTool,
};
