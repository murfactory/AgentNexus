import { NextResponse } from "next/server";
import { loadCustomerAccess, canAccessCustomer, type CustomerAccessContext } from "./customer-access";
import { getTranscriptById, type MeetingTranscript } from "@/shared/lib/db/transcripts-client";

export interface TranscriptCheckTarget {
  customer_slug: string | null;
  uploaded_by: string;
}

export function canReadTranscript(ctx: CustomerAccessContext, t: TranscriptCheckTarget): boolean {
  if (ctx.isAdmin) return true;
  if (t.customer_slug === null) return true; // kunden-loses Transcript: alle mit Knowledge-Tile
  return canAccessCustomer(ctx, t.customer_slug);
}

export function canWriteTranscript(ctx: CustomerAccessContext, t: TranscriptCheckTarget): boolean {
  if (ctx.isAdmin) return true;
  return ctx.email === t.uploaded_by;
}

export async function requireTranscriptAccess(
  id: string,
  mode: "read" | "write",
): Promise<
  | { ok: true; ctx: CustomerAccessContext; transcript: MeetingTranscript }
  | { ok: false; response: NextResponse }
> {
  const loaded = await loadCustomerAccess();
  if (!loaded.ok) return loaded;

  const transcript = await getTranscriptById(id);
  if (!transcript) {
    return { ok: false, response: NextResponse.json({ error: "not found" }, { status: 404 }) };
  }

  const allowed =
    mode === "read"
      ? canReadTranscript(loaded.ctx, transcript)
      : canWriteTranscript(loaded.ctx, transcript);
  if (!allowed) {
    return { ok: false, response: NextResponse.json({ error: "Access denied" }, { status: 403 }) };
  }

  return { ok: true, ctx: loaded.ctx, transcript };
}
