// shared/lib/rag/knowledge-source-rag.ts
import { indexManager } from "@/shared/lib/azure/index-manager";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { getTranscriptById } from "@/shared/lib/db/transcripts-client";
import { canAccessCustomer, type CustomerAccessContext } from "@/shared/lib/auth/customer-access";

export interface KnowledgeSelection {
  customerHubs: string[];
  sharedHubs: string[];
  transcriptIds: string[];
  inlineFiles: Array<{ name: string; rawText: string; tokens: number }>;
}

export interface SourceHit {
  source: string;
  object: string | null;
  type: string | null;
  score: number;
  originIndex: string;
  contentSnippet: string;
}

export interface RagResult {
  promptBlock: string;
  usedSources: SourceHit[];
  totalTokens: number;
}

const TOKEN_BUDGET = 50_000;

function approxTokens(s: string): number {
  return Math.ceil(s.length / 3.5);
}

export async function buildKnowledgeRagBlock(opts: {
  selection: KnowledgeSelection;
  query: string;
  topK?: number;
  accessCtx: CustomerAccessContext;
}): Promise<RagResult> {
  const { selection, query, accessCtx } = opts;
  const topK = Math.max(1, Math.min(opts.topK ?? 5, 20));

  // ── Resolve hub slugs to index names + permission-check ──────────────────
  // Build pickedHubIndices first so transcript-filter logic can reference it.
  const pickedHubIndices = new Set<string>();

  for (const slug of selection.customerHubs) {
    if (!canAccessCustomer(accessCtx, slug)) {
      throw new Error(`Access denied to customer hub '${slug}'`);
    }
    const c = await getCustomerBySlug(slug);
    if (c) pickedHubIndices.add(c.primary_index);
  }

  for (const slug of selection.sharedHubs) {
    // shared hubs are accessible to all — canAccessCustomer returns true for isShared=true,
    // but we don't have that flag here without a DB lookup; shared hubs require no access check.
    const c = await getCustomerBySlug(slug);
    if (c) pickedHubIndices.add(c.primary_index);
  }

  // ── Group transcripts by their index_name ────────────────────────────────
  const transcriptsByIndex: Record<string, string[]> = {};

  for (const id of selection.transcriptIds) {
    const t = await getTranscriptById(id);
    if (!t) continue;
    if (
      t.customer_slug &&
      !accessCtx.isAdmin &&
      accessCtx.allowed !== "*" &&
      !canAccessCustomer(accessCtx, t.customer_slug)
    ) {
      throw new Error(`Access denied to transcript '${id}'`);
    }
    transcriptsByIndex[t.index_name] ??= [];
    transcriptsByIndex[t.index_name].push(id);
  }

  // ── Build per-index filter expressions ───────────────────────────────────
  // If the index is also a picked hub, skip the filter (search whole hub).
  const filterExprs: Record<string, string> = {};
  for (const [indexName, ids] of Object.entries(transcriptsByIndex)) {
    if (!pickedHubIndices.has(indexName)) {
      filterExprs[indexName] = ids.map((id) => `transcript_id eq '${id}'`).join(" or ");
    }
  }

  // ── Combine all indices ───────────────────────────────────────────────────
  const indexSet = new Set<string>([
    ...pickedHubIndices,
    ...Object.keys(transcriptsByIndex),
  ]);

  // ── Run federated search ─────────────────────────────────────────────────
  const indices = [...indexSet];
  let hits: any[] = [];
  if (indices.length > 0) {
    hits = await indexManager.federatedSearch(query, indices, {
      top: topK,
      select: [
        "content",
        "metadata_source",
        "metadata_object",
        "metadata_type",
        "metadata_line_start",
        "metadata_line_end",
      ],
      filterByIndex: Object.keys(filterExprs).length > 0 ? filterExprs : undefined,
    });
  }

  // Score-boost transcript-summary chunks so they bubble up.
  hits.forEach((h: any) => {
    if (h.document?.metadata_type === "transcript_summary") {
      h.score = (h.score ?? 0) + 0.05;
    }
  });
  hits.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  // ── Format ───────────────────────────────────────────────────────────────
  const usedSources: SourceHit[] = [];
  const blockParts: string[] = [];
  let runningTokens = 0;

  blockParts.push("## Relevanter Kontext aus Knowledge Base\n");
  blockParts.push(
    "**WICHTIG:** Nutze die folgenden Quellen als Referenz. Wenn du dich auf eine Quelle beziehst, zitiere mit `[Quelle: <name>]`. Erfinde KEINE Objekte, Felder oder Zusammenhänge die hier nicht dokumentiert sind.\n",
  );

  for (const h of hits) {
    const doc = h.document ?? {};
    const content = String(doc.content ?? "");
    const sourceName = doc.metadata_source ?? "unknown";
    const objectName = doc.metadata_object ?? null;
    const typeName = doc.metadata_type ?? null;
    const score = h.score ?? 0;
    const originIndex = h.__origin_index ?? "";

    const tokens = approxTokens(content);
    if (runningTokens + tokens > TOKEN_BUDGET) {
      blockParts.push(`\n_(weitere ${hits.length - usedSources.length} Treffer aus Token-Budget weggelassen)_\n`);
      break;
    }
    runningTokens += tokens;

    const lineRange =
      doc.metadata_line_start != null && doc.metadata_line_end != null
        ? ` @${doc.metadata_line_start}-${doc.metadata_line_end}`
        : "";
    blockParts.push(
      `\n### [${sourceName}${objectName ? ` — ${objectName}` : ""}${lineRange}] (Score ${score.toFixed(2)})`,
    );
    if (typeName) blockParts.push(`Typ: ${typeName}`);
    blockParts.push("```");
    blockParts.push(content);
    blockParts.push("```");

    usedSources.push({
      source: sourceName,
      object: objectName,
      type: typeName,
      score,
      originIndex,
      contentSnippet: content.slice(0, 200),
    });
  }

  // ── Inline files (full-text inject, no search) ───────────────────────────
  for (const f of selection.inlineFiles) {
    if (runningTokens + f.tokens > TOKEN_BUDGET) {
      blockParts.push(`\n_(Inline-Datei '${f.name}' aus Token-Budget weggelassen)_\n`);
      continue;
    }
    runningTokens += f.tokens;
    blockParts.push(`\n### Inline-Datei: ${f.name} (~${f.tokens} Tokens, vollständig)`);
    blockParts.push("```");
    blockParts.push(f.rawText);
    blockParts.push("```");
    usedSources.push({
      source: f.name,
      object: "inline-file",
      type: "inline",
      score: 1,
      originIndex: "(inline)",
      contentSnippet: f.rawText.slice(0, 200),
    });
  }

  return {
    promptBlock: usedSources.length === 0 ? "" : blockParts.join("\n"),
    usedSources,
    totalTokens: runningTokens,
  };
}
