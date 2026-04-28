import type {
  MeetingTranscript,
  TranscriptSourceType,
} from "@/shared/lib/db/transcripts-client";

export type { MeetingTranscript, TranscriptSourceType };

export interface TranscriptListFilterClient {
  customer?: string;          // slug or "__none__" for kunden-los; omit for "all visible"
  from?: string;              // ISO datetime
  to?: string;                // ISO datetime
  q?: string;
  limit?: number;
  offset?: number;
}

export interface TranscriptCreateInput {
  title: string;
  customer_slug: string | null;
  occurred_at: string | null;
  source_type: TranscriptSourceType;
  raw_text: string;
  original_filename?: string | null;
}

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}

export const transcriptsApi = {
  list: (f: TranscriptListFilterClient = {}) => {
    const qs = new URLSearchParams();
    if (f.customer !== undefined) qs.set("customer", f.customer);
    if (f.from) qs.set("from", f.from);
    if (f.to) qs.set("to", f.to);
    if (f.q) qs.set("q", f.q);
    if (f.limit !== undefined) qs.set("limit", String(f.limit));
    if (f.offset !== undefined) qs.set("offset", String(f.offset));
    const query = qs.toString();
    return fetch(`/api/knowledge-base/transcripts${query ? `?${query}` : ""}`)
      .then((r) => j<{ transcripts: MeetingTranscript[] }>(r));
  },

  create: (input: TranscriptCreateInput) =>
    fetch("/api/knowledge-base/transcripts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }).then((r) => j<{ id: string; status: string }>(r)),

  createFromFile: async (input: {
    file: File;
    title: string;
    customer_slug: string | null;
    occurred_at: string | null;
    source_type: TranscriptSourceType;
  }) => {
    const fd = new FormData();
    fd.append("file", input.file);
    fd.append("title", input.title);
    if (input.customer_slug) fd.append("customer_slug", input.customer_slug);
    if (input.occurred_at) fd.append("occurred_at", input.occurred_at);
    fd.append("source_type", input.source_type);
    const r = await fetch("/api/knowledge-base/transcripts", {
      method: "POST",
      body: fd,
    });
    return j<{ id: string; status: string }>(r);
  },

  get: (id: string) =>
    fetch(`/api/knowledge-base/transcripts/${encodeURIComponent(id)}`)
      .then((r) => j<{ transcript: MeetingTranscript }>(r)),

  patch: (
    id: string,
    body: {
      title?: string;
      customer_slug?: string | null;
      occurred_at?: string | null;
      raw_text?: string;
    },
  ) =>
    fetch(`/api/knowledge-base/transcripts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true }>(r)),

  delete: (id: string) =>
    fetch(`/api/knowledge-base/transcripts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).then((r) => j<{ ok: true }>(r)),

  reindex: (id: string) =>
    fetch(
      `/api/knowledge-base/transcripts/${encodeURIComponent(id)}/reindex`,
      { method: "POST" },
    ).then((r) => j<{ status: string }>(r)),
};
