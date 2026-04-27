import {
  getTranscriptById, setIndexStatus, setSummary,
  type MeetingTranscript,
} from "@/shared/lib/db/transcripts-client";
import { parseTranscriptInput } from "@/features/knowledge/lib/ingestion/transcript-parser";
import { chunkBySpeaker, chunkPlainText } from "@/features/knowledge/lib/ingestion/transcript-chunker";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { SearchClient, AzureKeyCredential } from "@azure/search-documents";
import { AzureOpenAI } from "openai";
import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { getModelFor } from "@/shared/config/defaults";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "text-embedding-3-large";
const EMBEDDING_API_VERSION = process.env.AZURE_OPENAI_EMBEDDING_API_VERSION || "2024-02-15-preview";
const EMBED_BATCH = 16;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PreparedChunk {
  id: string;
  content: string;
  metadata_source: string;
  metadata_object: string;
  metadata_type: "transcript_chunk" | "transcript_summary";
  metadata_line_start: number | null;
  metadata_line_end: number | null;
  transcript_id: string;
  customer_slug: string | null;
  occurred_at: string | null;
  uploaded_by: string;
}

// ---------------------------------------------------------------------------
// Azure OpenAI embedding client
// ---------------------------------------------------------------------------

function getOpenAI(): AzureOpenAI {
  // OPENAI_BASE_URL/OPENAI_API_KEY are stripped at boot by instrumentation.ts,
  // so a plain Azure-configured client is safe.
  return new AzureOpenAI({
    apiKey: process.env.AZURE_OPENAI_API_KEY!,
    endpoint: process.env.AZURE_OPENAI_ENDPOINT!,
    apiVersion: EMBEDDING_API_VERSION,
  });
}

async function embedAll(texts: string[]): Promise<number[][]> {
  const client = getOpenAI();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const r = await client.embeddings.create({ model: EMBEDDING_DEPLOYMENT, input: batch });
    for (const item of r.data) out.push(item.embedding);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Azure Search helpers
// ---------------------------------------------------------------------------

function indexClient(indexName: string): SearchClient<object> {
  return new SearchClient(
    process.env.AZURE_SEARCH_ENDPOINT!,
    indexName,
    new AzureKeyCredential(process.env.AZURE_SEARCH_KEY!),
  );
}

async function pushChunks(indexName: string, chunks: PreparedChunk[], vectors: number[][]): Promise<void> {
  const docs = chunks.map((c, i) => ({ ...c, content_vector: vectors[i] }));
  const sc = indexClient(indexName);
  await sc.uploadDocuments(docs);
}

async function deleteAllChunksForTranscript(indexName: string, transcriptId: string): Promise<void> {
  const sc = indexClient(indexName);
  const ids: { id: string }[] = [];
  // Azure Search has no cursor API for filter-based deletes. 1000 covers even
  // very long meetings (~3000 words/hour × 3h ≈ 350 chunks). If transcripts can
  // accumulate stale chunks across many partial ingests without cleanup, paginate.
  const r = await sc.search("*", {
    filter: `transcript_id eq '${transcriptId}'`,
    select: ["id"],
    top: 1000,
  } as any);
  for await (const hit of r.results) ids.push({ id: (hit.document as any).id });
  if (ids.length > 0) await sc.deleteDocuments(ids as any);
}

// ---------------------------------------------------------------------------
// Summary generation
// ---------------------------------------------------------------------------

const SUMMARY_PROMPT =
  "Du bist ein Meeting-Zusammenfasser. Fasse das folgende Meeting-Transkript in 3-6 Sätzen zusammen. " +
  "Nenne Hauptthemen, Entscheidungen und Action Items. Antworte ausschließlich auf Deutsch, in Fließtext, ohne Aufzählung.";

async function generateSummary(rawText: string): Promise<string> {
  const truncated = rawText.length > 60000 ? rawText.slice(0, 60000) : rawText;
  return generateCompletion(
    getModelFor("transcriptSummary"),
    [{ role: "user", content: truncated }],
    SUMMARY_PROMPT,
  );
}

// ---------------------------------------------------------------------------
// Core ingest pipeline
// ---------------------------------------------------------------------------

/**
 * Ingest a stored MeetingTranscript row end-to-end:
 *   1. Parse raw_text (VTT → cues / plain text)
 *   2. Chunk (by speaker for VTT, sliding window for plain)
 *   3. Embed all chunks via Azure OpenAI
 *   4. Push chunk documents to Azure Cognitive Search index
 *   5. Generate a Foundry GPT summary, embed + push as a summary document
 *   6. Write summary back to DB (setSummary)
 *   7. Update index_status → "ready" with chunk_count + indexed_at
 *
 * On any failure the error is written to index_error and status is set to
 * "failed" before the error is re-thrown so callers can handle it.
 */
export async function ingestTranscript(transcriptId: string): Promise<void> {
  const t = await getTranscriptById(transcriptId);
  if (!t) throw new Error(`Transcript ${transcriptId} not found`);

  await setIndexStatus(transcriptId, "indexing", { error: null });

  try {
    // ── 1. Ensure the target index exists / has the right fields ────────────
    if (t.customer_slug === null) {
      await indexManager.ensureMeetingTranscriptsSharedIndex();
    } else {
      await indexManager.ensureTranscriptFieldsOnCustomerIndex(t.index_name);
    }

    // ── 2. Parse ─────────────────────────────────────────────────────────────
    const parsed = await parseTranscriptInput({
      source_type: t.source_type,
      text: t.raw_text,
    });

    // ── 3. Chunk ──────────────────────────────────────────────────────────────
    const chunks: PreparedChunk[] = [];

    if (parsed.kind === "vtt") {
      const speakerChunks = chunkBySpeaker(parsed.cues, { minTokens: 200, maxTokens: 600 });
      speakerChunks.forEach((c, i) => chunks.push({
        id: `${transcriptId}__c${i}`,
        content: c.content,
        metadata_source: t.title,
        metadata_object: c.speakers.join(", "),
        metadata_type: "transcript_chunk",
        metadata_line_start: Math.round(c.startSec),
        metadata_line_end: Math.round(c.endSec),
        transcript_id: transcriptId,
        customer_slug: t.customer_slug,
        occurred_at: t.occurred_at,
        uploaded_by: t.uploaded_by,
      }));
    } else {
      const plainChunks = chunkPlainText(parsed.rawText, { chunkTokens: 500, overlapTokens: 50 });
      plainChunks.forEach((c, i) => chunks.push({
        id: `${transcriptId}__c${i}`,
        content: c.content,
        metadata_source: t.title,
        metadata_object: "",
        metadata_type: "transcript_chunk",
        metadata_line_start: null,
        metadata_line_end: null,
        transcript_id: transcriptId,
        customer_slug: t.customer_slug,
        occurred_at: t.occurred_at,
        uploaded_by: t.uploaded_by,
      }));
    }

    if (chunks.length === 0) throw new Error("No chunks produced from transcript");

    // ── 4. Embed + push chunk documents ──────────────────────────────────────
    const chunkVecs = await embedAll(chunks.map((c) => c.content));
    await pushChunks(t.index_name, chunks, chunkVecs);

    // ── 5. Generate summary, embed + push summary document ───────────────────
    const summary = await generateSummary(parsed.rawText);
    const summaryChunk: PreparedChunk = {
      id: `${transcriptId}__summary`,
      content: summary,
      metadata_source: t.title,
      metadata_object: "summary",
      metadata_type: "transcript_summary",
      metadata_line_start: null,
      metadata_line_end: null,
      transcript_id: transcriptId,
      customer_slug: t.customer_slug,
      occurred_at: t.occurred_at,
      uploaded_by: t.uploaded_by,
    };
    const [summaryVec] = await embedAll([summary]);
    await pushChunks(t.index_name, [summaryChunk], [summaryVec]);

    // ── 6. Persist summary text to DB ─────────────────────────────────────────
    await setSummary(transcriptId, summary);

    // ── 7. Mark as ready ──────────────────────────────────────────────────────
    await setIndexStatus(transcriptId, "ready", {
      chunkCount: chunks.length + 1, // +1 for summary doc
      indexedAt: new Date().toISOString(),
      error: null,
    });
  } catch (err: any) {
    await setIndexStatus(transcriptId, "failed", {
      error: String(err?.stack ?? err?.message ?? err),
    });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Re-index (delete old chunks, then re-ingest)
// ---------------------------------------------------------------------------

/**
 * Delete all existing index documents for a transcript (from old + new index
 * if the index_name changed), then run the full ingest pipeline.
 *
 * @param transcriptId  - The transcript to re-index
 * @param oldIndexName  - Previous index name if the customer assignment changed
 */
export async function reindexTranscript(transcriptId: string, oldIndexName?: string): Promise<void> {
  const t = await getTranscriptById(transcriptId);
  if (!t) throw new Error(`Transcript ${transcriptId} not found`);

  // Delete from old index (may be same as current if customer_slug didn't change)
  await deleteAllChunksForTranscript(oldIndexName ?? t.index_name, transcriptId);

  // If the index name actually changed, also clean up any stale docs in the new index
  if (oldIndexName && oldIndexName !== t.index_name) {
    await deleteAllChunksForTranscript(t.index_name, transcriptId);
  }

  await ingestTranscript(transcriptId);
}
