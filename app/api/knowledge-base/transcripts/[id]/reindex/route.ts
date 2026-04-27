import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireTranscriptAccess } from "@/shared/lib/auth/transcript-access";
import { reindexTranscript } from "@/shared/lib/ingestion/transcript-ingest";

interface Params { params: Promise<{ id: string }> }

export async function POST(_req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "write");
  if (!access.ok) return access.response;

  void reindexTranscript(id).catch((e) =>
    console.error(`[transcripts reindex] failed for ${id}:`, e),
  );
  return NextResponse.json({ status: "indexing" }, { status: 202 });
}
