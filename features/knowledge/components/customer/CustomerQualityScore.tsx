// features/knowledge/components/customer/CustomerQualityScore.tsx
"use client";
import { useMemo } from "react";
import type { SourceRow } from "../../lib/customer-api";
import { computeQualityScore } from "@/shared/lib/customers/quality-score";
import type { SourceFacet } from "@/shared/lib/azure/index-manager";

export function CustomerQualityScore({ sources }: { sources: SourceRow[] }) {
  const { score, hints } = useMemo(() => {
    // Map UI SourceRow → shared SourceFacet (compatible fields)
    const mapped: SourceFacet[] = sources.map((s) => ({
      source: s.source,
      chunkCount: s.chunkCount,
      latestIndexedAt: s.latestIndexedAt,
      metadataType: s.metadataType,
    }));
    const chunkCount = mapped.reduce((sum, s) => sum + s.chunkCount, 0);
    return computeQualityScore(mapped, chunkCount);
  }, [sources]);

  const color = score >= 70 ? "text-green-400" : score >= 40 ? "text-yellow-400" : "text-red-400";

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-5">
      <div className="flex items-center gap-4">
        <div>
          <h3 className="text-sm font-semibold text-white">Knowledge-Qualität</h3>
          <p className="text-xs text-gray-500">Mehr Quellen, Vielfalt und Aktualität → höherer Score</p>
        </div>
        <div className={`ml-auto text-3xl font-bold ${color}`}>{score} / 100</div>
      </div>
      {hints.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-gray-400">
          {hints.map((h, i) => <li key={i}>· {h}</li>)}
        </ul>
      )}
    </div>
  );
}
