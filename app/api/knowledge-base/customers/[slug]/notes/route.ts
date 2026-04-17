// app/api/knowledge-base/customers/[slug]/notes/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getCustomerBySlug, updateCustomerNotes } from "@/shared/lib/db/customers-client";
import { indexManager } from "@/shared/lib/azure/index-manager";
// Wiederverwendung der Upload-/Chunk-/Embed-/Index-Pipeline via Thin-Wrapper:
import { indexTextContent } from "@/app/api/knowledge-base/service";

const CHUNK_SIZE = 2000;
const CHUNK_OVERLAP = 200;
const MAX_NOTES_LEN = 50_000;
const META_TYPE = "customer-notes";
const META_SOURCE = "internal-notes";

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const { slug } = await ctx.params;
  const c = await getCustomerBySlug(slug);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  const body = await req.json();
  const notes = String(body.notes ?? "");
  if (notes.length > MAX_NOTES_LEN) {
    return NextResponse.json(
      { error: `notes too long (max ${MAX_NOTES_LEN})` },
      { status: 400 },
    );
  }

  // 1) Upsert notes in DB column (source of truth for readback)
  await updateCustomerNotes(slug, notes);

  // 2) Re-index as chunks so chat can cite them.
  //    Upload-first, delete-later → no gap where notes disappear on error.
  const client = indexManager.getClient(c.primary_index);
  const newIds: string[] = [];
  let chunksDeleted = 0;

  if (notes.trim()) {
    const chunks = chunkText(notes, CHUNK_SIZE, CHUNK_OVERLAP);
    for (const chunk of chunks) {
      const id = await indexTextContent({
        indexName: c.primary_index,
        content: chunk,
        metadataSource: META_SOURCE,
        metadataType: META_TYPE,
        metadataObject: null,
      });
      if (id) newIds.push(id);
    }
  }

  // Delete previous customer-notes chunks (all except the ones we just wrote)
  try {
    const r = await client.search("*", {
      filter: `metadata_type eq '${META_TYPE}'`,
      top: 1000,
      select: ["id"],
    });
    const toDelete: { id: string }[] = [];
    const newSet = new Set(newIds);
    for await (const hit of r.results) {
      const id = (hit.document as any).id;
      if (!newSet.has(id)) toDelete.push({ id });
    }
    if (toDelete.length) {
      await client.deleteDocuments(toDelete);
      chunksDeleted = toDelete.length;
    }
  } catch (e) {
    console.warn(`[notes PUT] delete old notes failed:`, e);
  }

  return NextResponse.json({
    chunks_indexed: newIds.length,
    chunks_deleted: chunksDeleted,
  });
}

function chunkText(text: string, size: number, overlap: number): string[] {
  if (text.length <= size) return [text];
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    out.push(text.slice(i, i + size));
    i += size - overlap;
  }
  return out;
}
