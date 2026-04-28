"use client";
import { TranscriptsOverview } from "@/features/knowledge/components/transcripts/TranscriptsOverview";
import { usePageTitle } from "@/shared/components/page-title";
import { TileGuard } from "@/shared/components/tile-guard";

export default function TranscriptsPage() {
  usePageTitle("Meeting-Transcripte");
  return (
    <TileGuard tileKey="knowledge">
      <div className="p-6">
        <TranscriptsOverview />
      </div>
    </TileGuard>
  );
}
