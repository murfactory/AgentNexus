// shared/lib/customers/quality-score.ts
import type { SourceFacet } from "@/shared/lib/azure/index-manager";

export interface QualityScoreResult {
  score: number; // 0-100
  breakdown: {
    sourceCount: number;
    typeDiversity: number;
    freshness: number;
    hasNotes: number;
  };
  hints: string[]; // missing types / freshness warnings
}

const EXPECTED_TYPES = ["al-code", "markdown", "customer-notes"];

export function computeQualityScore(
  sources: SourceFacet[],
  chunkCount: number,
): QualityScoreResult {
  // 1) source count (max 35): log scale
  const sourceCountPts = Math.min(35, Math.round(10 * Math.log10(chunkCount + 1)));

  // 2) type diversity (max 25): 5 points per distinct metadata_type, cap 25
  const distinctTypes = new Set(sources.map((s) => s.metadataType).filter(Boolean));
  const typeDiversityPts = Math.min(25, distinctTypes.size * 5);

  // 3) freshness (max 25): average age
  const now = Date.now();
  const ages = sources
    .map((s) =>
      s.latestIndexedAt ? (now - new Date(s.latestIndexedAt).getTime()) / 86_400_000 : null,
    )
    .filter((x): x is number => x !== null);
  const avgAge = ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null;
  let freshnessPts = 0;
  if (avgAge === null) freshnessPts = 0;
  else if (avgAge < 30) freshnessPts = 25;
  else if (avgAge < 90) freshnessPts = 15;
  else if (avgAge < 365) freshnessPts = 5;

  // 4) notes present (max 15)
  const hasNotes = sources.some(
    (s) => s.metadataType === "customer-notes" || s.source === "internal-notes",
  );
  const hasNotesPts = hasNotes ? 15 : 0;

  const total = sourceCountPts + typeDiversityPts + freshnessPts + hasNotesPts;

  // Hints
  const hints: string[] = [];
  for (const t of EXPECTED_TYPES) {
    if (!distinctTypes.has(t)) hints.push(`Fehlt: ${t}`);
  }
  if (avgAge !== null && avgAge > 90) hints.push(`Durchschnittsalter der Quellen > 90 Tage`);
  if (chunkCount < 10)
    hints.push(`Nur ${chunkCount} Chunks — mehr Material hochladen oder indexieren`);

  return {
    score: Math.min(100, total),
    breakdown: {
      sourceCount: sourceCountPts,
      typeDiversity: typeDiversityPts,
      freshness: freshnessPts,
      hasNotes: hasNotesPts,
    },
    hints,
  };
}
