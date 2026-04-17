// shared/lib/customers/profile-generator.ts
//
// Generates a compact, factual customer profile (incl. Mermaid diagram)
// from the knowledge chunks stored in the customer's primary index.
//
// Uses the Anthropic-compatible Messages API via raw fetch — same pattern
// as `shared/lib/services/claude-code-service.ts`. Supports both Anthropic
// directly and Z.ai-style proxies via `ANTHROPIC_BASE_URL`.
import { indexManager } from "@/shared/lib/azure/index-manager";
import { DEFAULT_CLAUDE_MODEL } from "@/shared/config/defaults";

const MODEL = process.env.ANTHROPIC_MODEL || DEFAULT_CLAUDE_MODEL;
const MIN_CHUNKS_FOR_PROFILE = 5;
const SAMPLE_SIZE = 15;
const MAX_TOKENS = 2500;

export interface CustomerProfile {
  overview: string;
  bc_setup: string;
  integrations: string;
  specialties: string[];
  mermaid: string | null;
}

export interface ProfileResult {
  profile: CustomerProfile | null;
  chunkCount: number;
  reason?: string; // filled when profile is null
}

export async function generateCustomerProfile(params: {
  customerName: string;
  bcVersion?: string | null;
  primaryIndex: string;
}): Promise<ProfileResult> {
  const { customerName, bcVersion, primaryIndex } = params;
  const client = indexManager.getClient(primaryIndex);

  // Count
  let chunkCount = 0;
  try {
    const countR = await client.search("*", { top: 0, includeTotalCount: true });
    chunkCount = countR.count ?? 0;
  } catch (e) {
    console.warn(`[profile-generator] count failed for index ${primaryIndex}:`, e);
    return { profile: null, chunkCount: 0, reason: "index_unavailable" };
  }

  if (chunkCount < MIN_CHUNKS_FOR_PROFILE) {
    return { profile: null, chunkCount, reason: "not_enough_material" };
  }

  // Pull a diverse sample:
  //   - customer-notes (all)
  //   - Newest chunks (by indexed_at desc) — up to SAMPLE_SIZE
  const samples: string[] = [];
  try {
    const notesR = await client.search("*", {
      filter: "metadata_type eq 'customer-notes'",
      top: 20,
      select: ["content"],
    });
    for await (const hit of notesR.results) {
      samples.push(`[Notizen]\n${(hit.document as any).content}`);
    }
  } catch {
    /* ignore */
  }

  try {
    const recentR = await client.search("*", {
      top: SAMPLE_SIZE,
      orderBy: ["indexed_at desc"],
      select: ["content", "metadata_source", "metadata_type", "metadata_object"],
    });
    for await (const hit of recentR.results) {
      const d = hit.document as any;
      const header = `[${d.metadata_type ?? "?"} · ${d.metadata_source ?? "?"}${
        d.metadata_object ? " · " + d.metadata_object : ""
      }]`;
      samples.push(`${header}\n${String(d.content).slice(0, 1200)}`);
    }
  } catch {
    /* ignore */
  }

  const joined = samples.slice(0, 20).join("\n\n---\n\n");

  // ── Call Anthropic-compatible Messages API via raw fetch ────────
  const apiKey =
    process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.warn(
      "[profile-generator] No ANTHROPIC_AUTH_TOKEN or ANTHROPIC_API_KEY set.",
    );
    return { profile: null, chunkCount, reason: "api_error" };
  }

  const baseUrl = process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com";
  const endpoint = baseUrl.endsWith("/v1/messages")
    ? baseUrl
    : `${baseUrl.replace(/\/$/, "")}/v1/messages`;

  const systemPrompt = `Du bist ein Business-Central-Berater-Assistent. Aus den gegebenen Knowledge-Chunks eines Kunden erstellst du ein knappes, faktentreues Kunden-Profil. Erfinde nichts was nicht in den Chunks steht. Wenn etwas nicht ableitbar ist, lass das Feld leer oder schreib "unbekannt". Antworte AUSSCHLIESSLICH als JSON, kein Markdown, kein Prosa-Prefix.`;

  const userPrompt = `Kundenname: ${customerName}
BC-Version: ${bcVersion ?? "unbekannt"}

Wissens-Chunks (verkürzt):
${joined}

Generiere das Profil als JSON mit exakt diesen Feldern:
{
  "overview": "2-3 Absätze: Branche, Geschäftsmodell, Hauptprodukte.",
  "bc_setup": "BC-Module, Customizations, Object-ID-Bereich falls erkennbar.",
  "integrations": "APIs, externe Systeme, Middleware, EDI, wenn erkennbar.",
  "specialties": ["Stichpunkt 1", "Stichpunkt 2"],
  "mermaid": "Ein gültiges Mermaid-Flowchart (flowchart TD ...) der Hauptprozesse. Wenn nicht ableitbar: null."
}`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: systemPrompt,
        messages: [
          {
            role: "user",
            content: userPrompt,
          },
        ],
      }),
    });
  } catch (e: any) {
    console.error("[profile-generator] fetch failed:", e?.message ?? e);
    return { profile: null, chunkCount, reason: "api_error" };
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error(
      `[profile-generator] API error ${response.status}:`,
      errText.substring(0, 500),
    );
    return { profile: null, chunkCount, reason: "api_error" };
  }

  let data: any;
  try {
    data = await response.json();
  } catch (e: any) {
    console.error("[profile-generator] response JSON parse failed:", e?.message ?? e);
    return { profile: null, chunkCount, reason: "api_error" };
  }

  // Response-Shape: { content: [{ type: "text", text: "..." }, ...] }
  const contentArr = Array.isArray(data?.content) ? data.content : [];
  const textBlock = contentArr.find((b: any) => b?.type === "text");
  const rawText = typeof textBlock?.text === "string" ? textBlock.text : "";

  if (!rawText) {
    console.warn("[profile-generator] empty text block in response");
    return { profile: null, chunkCount, reason: "parse_error" };
  }

  const cleaned = rawText
    .trim()
    .replace(/^```json\n?/, "")
    .replace(/```$/, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Partial<CustomerProfile>;
    // Soft-validate fields
    const profile: CustomerProfile = {
      overview: typeof parsed.overview === "string" ? parsed.overview : "",
      bc_setup: typeof parsed.bc_setup === "string" ? parsed.bc_setup : "",
      integrations:
        typeof parsed.integrations === "string" ? parsed.integrations : "",
      specialties: Array.isArray(parsed.specialties)
        ? parsed.specialties.filter((s): s is string => typeof s === "string")
        : [],
      mermaid: typeof parsed.mermaid === "string" ? parsed.mermaid : null,
    };
    return { profile, chunkCount };
  } catch (e: any) {
    console.warn("[profile-generator] JSON parse failed:", e?.message ?? e);
    return { profile: null, chunkCount, reason: "parse_error" };
  }
}
