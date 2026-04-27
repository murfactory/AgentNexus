import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { requireTranscriptAccess } from "@/shared/lib/auth/transcript-access";
import { patchTranscript, deleteTranscript } from "@/shared/lib/db/transcripts-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { reindexTranscript } from "@/shared/lib/ingestion/transcript-ingest";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { MEETING_TRANSCRIPTS_SHARED_INDEX } from "@/shared/lib/azure/transcript-index-schema";

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "read");
  if (!access.ok) return access.response;
  return NextResponse.json({ transcript: access.transcript });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "write");
  if (!access.ok) return access.response;

  const body = await req.json();
  const oldIndex = access.transcript.index_name;
  const oldCustomerSlug = access.transcript.customer_slug;

  // customer_slug change → resolve new index_name; either another customer's index or the shared index.
  let nextIndexName: string | undefined = undefined;
  if (body.customer_slug !== undefined && body.customer_slug !== oldCustomerSlug) {
    if (body.customer_slug === null) {
      nextIndexName = MEETING_TRANSCRIPTS_SHARED_INDEX;
    } else {
      const c = await getCustomerBySlug(body.customer_slug);
      if (!c) return NextResponse.json({ error: "customer not found" }, { status: 404 });
      const allowed =
        access.ctx.isAdmin ||
        access.ctx.allowed === "*" ||
        (access.ctx.allowed as string[]).includes(body.customer_slug);
      if (!allowed) return NextResponse.json({ error: "Access denied to new customer" }, { status: 403 });
      nextIndexName = c.primary_index;
    }
  }

  await patchTranscript(id, {
    title: body.title,
    customer_slug: body.customer_slug,
    index_name: nextIndexName,
    occurred_at: body.occurred_at,
    raw_text: body.raw_text,
  });

  // Re-index if raw_text changed OR customer_slug/index_name moved
  if (body.raw_text !== undefined || nextIndexName !== undefined) {
    void reindexTranscript(id, nextIndexName ? oldIndex : undefined).catch((e) =>
      console.error(`[transcripts PATCH] reindex failed for ${id}:`, e),
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;
  const { id } = await params;
  const access = await requireTranscriptAccess(id, "write");
  if (!access.ok) return access.response;

  // Drop chunks from index. Non-fatal — DB delete is the source of truth for "exists".
  // Use the DB-round-tripped id from access.transcript to avoid any OData-filter
  // injection risk via the raw route param.
  try {
    const sc = indexManager.getClient(access.transcript.index_name);
    const ids: { id: string }[] = [];
    const r = await sc.search("*", {
      filter: `transcript_id eq '${access.transcript.id}'`,
      select: ["id"],
      top: 1000,
    } as any);
    for await (const hit of r.results) ids.push({ id: (hit.document as any).id });
    if (ids.length > 0) await sc.deleteDocuments(ids as any);
  } catch (e) {
    console.warn(`[transcripts DELETE] index cleanup non-fatal for ${id}:`, e);
  }

  await deleteTranscript(id);
  return NextResponse.json({ ok: true });
}
