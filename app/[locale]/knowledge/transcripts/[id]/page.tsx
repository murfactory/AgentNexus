"use client";
import { use } from "react";
import { TranscriptDetail } from "@/features/knowledge/components/transcripts/TranscriptDetail";
import { TileGuard } from "@/shared/components/tile-guard";

interface Props { params: Promise<{ id: string }> }

export default function TranscriptDetailPage({ params }: Props) {
  const { id } = use(params);
  return (
    <TileGuard tileKey="knowledge">
      <div className="p-6">
        <TranscriptDetail id={id} />
      </div>
    </TileGuard>
  );
}
