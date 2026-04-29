// shared/lib/release/summarize-release.ts
import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { getModelFor } from "@/shared/config/defaults";

export interface ReleaseSummaryInput {
  prNumber: number;
  prTitle: string;
  prBody: string | null;
  changedFiles: string[];
}

export interface ReleaseSummary {
  headline: string; // ≤ 90 chars, German, user-facing
  body: string;     // ≤ 200 chars, 1-2 sentences, what the user gets
}

const SYSTEM_PROMPT =
  "Du bist die Release-Notes-Stimme einer internen Business-App (RSM Solution Nexus). " +
  "Aus einem Pull-Request machst du eine kurze, freundliche In-App-Benachrichtigung in DEUTSCH, " +
  "die auch Nicht-Entwickler verstehen. " +
  "Keine Tech-Begriffe, keine Datei-Pfade, keine Commit-Hashes. " +
  "Sprich den Nutzen aus Anwendersicht: Was kann der Nutzer jetzt, was vorher schwierig oder kaputt war? " +
  "Antworte ausschließlich als JSON-Objekt mit den Feldern `headline` (max 90 Zeichen) und `body` (max 200 Zeichen, 1-2 Sätze). " +
  "Falls der PR rein technisch ist (z.B. CI, Lockfile, Refactoring ohne sichtbare Änderung), formuliere die Headline neutral wie " +
  "\"Stabilität verbessert\" oder \"Performance-Optimierung\" und beschreibe im body knapp, was Nutzer indirekt davon haben.";

function buildUserPrompt(input: ReleaseSummaryInput): string {
  const filesPreview = input.changedFiles.slice(0, 10).join("\n");
  const bodyPreview = input.prBody ? input.prBody.slice(0, 1500) : "(keine Beschreibung)";
  return [
    `PR #${input.prNumber}`,
    `Titel: ${input.prTitle}`,
    "",
    "PR-Beschreibung:",
    bodyPreview,
    "",
    "Geänderte Dateien (Auszug):",
    filesPreview || "(keine)",
  ].join("\n");
}

function fallbackSummary(input: ReleaseSummaryInput): ReleaseSummary {
  // Strip conventional-commit prefixes (`feat(scope):`, `fix:`) from the title
  // so a humane fallback still reads OK if the LLM call fails.
  const stripped = input.prTitle.replace(/^[a-z]+(\([^)]*\))?:\s*/i, "").trim();
  const headline = stripped.length > 90 ? stripped.slice(0, 87) + "…" : stripped;
  return {
    headline: headline || `Update #${input.prNumber}`,
    body: "Neue Verbesserungen sind live. Details siehe Pull Request.",
  };
}

export async function summarizeRelease(input: ReleaseSummaryInput): Promise<ReleaseSummary> {
  try {
    const raw = await generateCompletion(
      getModelFor("releaseSummary"),
      [{ role: "user", content: buildUserPrompt(input) }],
      SYSTEM_PROMPT,
      "json_object",
    );
    // Reasoning-Modelle wie gpt-5.4 haben keinen JSON-Mode-Flag, daher
    // defensiv Markdown-Fences abziehen — gleiches Pattern wie ai-coding-agent.
    const cleaned = String(raw).trim()
      .replace(/^```(?:json)?\n?/i, "")
      .replace(/\n?```$/i, "")
      .trim();
    const parsed = JSON.parse(cleaned);
    const headline = String(parsed.headline ?? "").trim();
    const body = String(parsed.body ?? "").trim();
    if (!headline || !body) return fallbackSummary(input);
    // Hard caps match Notifications.title (200) and body (1000) column widths.
    return {
      headline: headline.length > 200 ? headline.slice(0, 197) + "…" : headline,
      body: body.length > 1000 ? body.slice(0, 997) + "…" : body,
    };
  } catch (err) {
    console.error("[release-summary] LLM failed for PR", input.prNumber, err);
    return fallbackSummary(input);
  }
}
