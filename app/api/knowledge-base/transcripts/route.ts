import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { loadCustomerAccess } from "@/shared/lib/auth/customer-access";
import { listTranscripts, insertTranscript } from "@/shared/lib/db/transcripts-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { ingestTranscript } from "@/shared/lib/ingestion/transcript-ingest";
import { MEETING_TRANSCRIPTS_SHARED_INDEX } from "@/shared/lib/azure/transcript-index-schema";

export async function GET(req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const access = await loadCustomerAccess();
  if (!access.ok) return access.response;

  const url = new URL(req.url);
  const customerParam = url.searchParams.get("customer");
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  const q = url.searchParams.get("q") ?? undefined;
  const limit = Number(url.searchParams.get("limit") ?? 100);
  const offset = Number(url.searchParams.get("offset") ?? 0);

  // Permission filter:
  // Admin or allowed='*' → see everything. Otherwise: kunden-lose always visible
  // plus any allowed customer slugs.
  const isWildcardAccess = access.ctx.isAdmin || access.ctx.allowed === "*";
  const slugsFilter = isWildcardAccess
    ? undefined
    : (access.ctx.allowed as string[]);

  let customer_slug: string | null | undefined = undefined;
  if (customerParam !== null && customerParam !== "") {
    customer_slug = customerParam === "__none__" ? null : customerParam;
  }

  // If user explicitly filters by a concrete customer slug, verify access.
  // Without this check, a non-admin could enumerate any customer's transcripts
  // by passing ?customer=<slug> directly (the row-filter alone wouldn't gate it).
  if (customer_slug !== null && customer_slug !== undefined && !isWildcardAccess) {
    const slugAllowed = (access.ctx.allowed as string[]).includes(customer_slug);
    if (!slugAllowed) {
      return NextResponse.json({ error: `Access denied to '${customer_slug}'` }, { status: 403 });
    }
  }

  const transcripts = await listTranscripts({
    customer_slug,
    customer_slugs_in: customer_slug !== undefined ? undefined : slugsFilter,
    include_orphan: customer_slug !== undefined ? undefined : true,
    from, to, q, limit, offset,
  });

  return NextResponse.json({ transcripts });
}

export async function POST(req: NextRequest) {
  const denied = await requireTileAccess("knowledge");
  if (denied) return denied;

  const access = await loadCustomerAccess();
  if (!access.ok) return access.response;

  let title: string;
  let customer_slug: string | null;
  let occurred_at: string | null;
  let source_type: "vtt" | "docx" | "md" | "paste";
  let original_filename: string | null;
  let raw_text: string;

  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const fd = await req.formData();
    title = String(fd.get("title") ?? "");
    const cs = fd.get("customer_slug");
    customer_slug = cs === null || cs === "" ? null : String(cs);
    const occ = fd.get("occurred_at");
    occurred_at = occ === null || occ === "" ? null : String(occ);
    source_type = String(fd.get("source_type") ?? "paste") as any;
    const file = fd.get("file") as File | null;
    if (file) {
      original_filename = file.name;
      raw_text = await file.text();
    } else {
      original_filename = null;
      raw_text = String(fd.get("raw_text") ?? "");
    }
  } else {
    const body = await req.json();
    title = body.title;
    customer_slug = body.customer_slug ?? null;
    occurred_at = body.occurred_at ?? null;
    source_type = body.source_type;
    original_filename = body.original_filename ?? null;
    raw_text = body.raw_text;
  }

  if (!title || !raw_text || !source_type) {
    return NextResponse.json({ error: "title, raw_text, source_type required" }, { status: 400 });
  }
  if (!["vtt", "docx", "md", "paste"].includes(source_type)) {
    return NextResponse.json({ error: "invalid source_type" }, { status: 400 });
  }

  // Permission check + index resolution
  let index_name: string;
  if (customer_slug === null) {
    index_name = MEETING_TRANSCRIPTS_SHARED_INDEX;
  } else {
    const customer = await getCustomerBySlug(customer_slug);
    if (!customer) {
      return NextResponse.json({ error: `customer '${customer_slug}' not found` }, { status: 404 });
    }
    const allowed =
      access.ctx.isAdmin ||
      access.ctx.allowed === "*" ||
      (access.ctx.allowed as string[]).includes(customer_slug);
    if (!allowed) {
      return NextResponse.json({ error: `Access denied to '${customer_slug}'` }, { status: 403 });
    }
    index_name = customer.primary_index;
  }

  const { id } = await insertTranscript({
    title,
    customer_slug,
    index_name,
    occurred_at,
    source_type,
    original_filename,
    raw_text,
    uploaded_by: access.ctx.email,
  });

  // Fire-and-forget. Errors land in the DB row via setIndexStatus.
  void ingestTranscript(id).catch((e) => console.error(`[transcripts POST] ingest failed for ${id}:`, e));

  return NextResponse.json({ id, status: "pending" }, { status: 202 });
}
