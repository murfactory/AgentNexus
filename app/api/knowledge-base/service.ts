import {
  SearchClient,
  SearchIndexClient,
  AzureKeyCredential,
  SearchIndex,
} from "@azure/search-documents";
import { AzureOpenAI } from "openai";
import { v4 as uuidv4 } from "uuid";
import AdmZip from "adm-zip";
import { parseALFile, enrichChunk } from "@/features/knowledge/lib/ingestion/al-parser";
import { extractSymbols } from "@/features/knowledge/lib/ingestion/al-symbols";
import {
  ensureSymbolsIndexExists,
  indexSymbolsForFile,
} from "@/shared/lib/rag/symbol-upload";
import { symbolsIndexNameFromCustomerIndex } from "@/shared/lib/rag/symbol-index-schema";
import { chunkCodeFile, isCodeFile } from "@/features/knowledge/lib/ingestion/code-chunker";
import { parseAppJson } from "@/features/knowledge/lib/ingestion/app-parser";
import { scrubPII } from "@/features/knowledge/lib/ingestion/file-processor";
import { extractExcelText } from "@/features/knowledge/lib/ingestion/excel-parser";
import { extractDocxText } from "@/features/knowledge/lib/ingestion/docx-parser";
import { extractImageText } from "@/features/knowledge/lib/ingestion/image-parser";
import { checkQuota, trackUsage } from "@/shared/lib/cost/quota-manager";
// import * as pdfParseModule from "pdf-parse"; // Removed: using require() for v1 compatibility
import yauzl from "yauzl";
import fs from "fs";

// ... (existing imports)
import pLimit from "p-limit";

import { DEFAULT_EMBEDDING_MODEL, DEFAULT_ANALYSIS_MODEL, AZURE_OPENAI_API_VERSION } from '@/shared/config/defaults';
import { resolveTileAiConfig } from '@/shared/lib/ai/tile-ai-config';
import { TileAiDisabledError } from '@/shared/lib/ai/errors';

// Configuration
const SEARCH_ENDPOINT = process.env.AZURE_SEARCH_ENDPOINT!;
const SEARCH_KEY = process.env.AZURE_SEARCH_KEY!;
const INDEX_NAME = process.env.AZURE_SEARCH_INDEX || "bc-expert-index";
const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT!;
const AZURE_OPENAI_KEY = process.env.AZURE_OPENAI_API_KEY!;
const EMBEDDING_DEPLOYMENT = DEFAULT_EMBEDDING_MODEL;
const ANALYSIS_DEPLOYMENT = DEFAULT_ANALYSIS_MODEL;
const API_VERSION = AZURE_OPENAI_API_VERSION;

/**
 * Track which symbols-* indexes we've ensured this process already, so large
 * multi-file ingests don't hammer the Azure Search management API with a
 * createOrUpdateIndex call per AL file.
 */
const ensuredSymbolsIndexes = new Set<string>();

const VALID_EXTENSIONS = [
  ".al",
  ".md",
  ".txt",
  ".json",
  ".xml",
  ".ts",
  ".js",
  ".html",
  ".css",
  ".yaml",
  ".yml",
  ".pdf",
  ".xlsx",
  ".xlsm",
  ".csv",
  ".docx",
  ".png",
  ".jpg",
  ".jpeg",
  ".tiff",
  ".tif",
  ".bmp",
];

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".tiff", ".tif", ".bmp"]);
const IMAGE_CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".tiff": "image/tiff",
  ".tif": "image/tiff",
  ".bmp": "image/bmp",
};

function extOf(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
}

function toBuffer(content: string | Buffer): Buffer {
  return Buffer.isBuffer(content) ? content : Buffer.from(content);
}

// POLYFILL: Global fix for 'DOMMatrix is not defined' in pdf-parse/pdfjs-dist
// Must be defined on global/globalThis before library use
if (typeof global.DOMMatrix === "undefined") {
  const MockDOMMatrix = class DOMMatrix {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;
    m11 = 1;
    m12 = 0;
    m13 = 0;
    m14 = 0;
    m21 = 0;
    m22 = 1;
    m23 = 0;
    m24 = 0;
    m31 = 0;
    m32 = 0;
    m33 = 1;
    m34 = 0;
    m41 = 0;
    m42 = 0;
    m43 = 0;
    m44 = 1;
    constructor() {}
    toString() {
      return "matrix(1, 0, 0, 1, 0, 0)";
    }
    translate() {
      return this;
    }
    scale() {
      return this;
    }
    setMatrixValue() {
      return this;
    }
  };
  (global as any).DOMMatrix = MockDOMMatrix;
  (globalThis as any).DOMMatrix = MockDOMMatrix;
}

// Helper: Chunk text
export function chunkText(text: string, chunkSize = 1500, overlap = 200) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end));
    start += chunkSize - overlap;
  }
  return chunks;
}

// Helper: Retry Wrapper (Exponential Backoff)
async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delay = 1000,
): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    if (
      retries > 0 &&
      (error?.status === 429 || error?.code === "429" || error?.status >= 500)
    ) {
      const nextDelay = delay * 2;
      console.warn(
        `[Retry] API Limit hit. Retrying in ${delay}ms... (Attempts left: ${retries})`,
      );
      await new Promise((res) => setTimeout(res, delay));
      return withRetry(fn, retries - 1, nextDelay);
    }
    throw error;
  }
}

// Helper: Batch Upload
async function uploadInBatches(
  client: SearchClient<any>,
  documents: any[],
  batchSize = 100,
  sendLog: (msg: string) => void,
) {
  if (documents.length === 0) return;
  sendLog(
    `  > [Batch] Uploading ${documents.length} chunks in batches of ${batchSize}...`,
  );

  for (let i = 0; i < documents.length; i += batchSize) {
    const batch = documents.slice(i, i + batchSize);
    try {
      await client.uploadDocuments(batch);
    } catch (e: any) {
      console.error("Batch upload failed", e);
      sendLog(
        `    x [Error] Batch ${Math.floor(i / batchSize) + 1} failed: ${e.message}`,
      );
      throw e;
    }
  }
}

// Helper: Deep Analysis (V2 with Semantic Description)
export async function performDeepAnalysis(
  filename: string,
  content: string,
  client: AzureOpenAI,
): Promise<{
  summary: string;
  semanticDescription: string;
  dependencies: string[];
  logicTags: string[];
  searchKeywords: string[];
  relatedObjects: string[];
}> {
  const tileCfg = await resolveTileAiConfig('knowledge');
  if (!tileCfg.enabled) throw new TileAiDisabledError('knowledge');
  const analysisModel = tileCfg.modelIsExplicit ? tileCfg.model : ANALYSIS_DEPLOYMENT;
  const systemMessage = tileCfg.systemPrompt ?? "Respond in JSON.";

  try {
    const prompt = `You are a Principal BC Architect. Analyze this AL file for a High-End RAG system.
        Filename: ${filename}
        
        Return a JSON object with:
        - "summary": Concise business summary (one sentence).
        - "semanticDescription": A deep technical explanation of the business logic, data flow, and side effects. Target a senior developer.
        - "dependencies": specific Codeunits, Tables, or Enums used.
        - "logicTags": ["Posting", "Validation", "UI", "Integration", "Report", "Permissions"] (Select relevant)
        - "searchKeywords": Array of strings. Include:
             1. The object name in English.
             2. The object name in German (common translation, e.g. "Verkaufseinrichtung" for "Sales Setup").
             3. Functional synonyms a consultant might use.
        - "relatedObjects": Array of strings. Names of critical related objects.
        
        CODE:
        ${content.slice(0, 25000)} 
        `;

    // Note: Using gpt-5.2-chat as requested
    // Cost Control: Check Quota
    const estimatedTokens = Math.ceil((prompt.length + 500) / 4);
    await checkQuota(estimatedTokens);

    const res = await withRetry(() =>
      client.chat.completions.create({
        model: analysisModel,
        messages: [
          { role: "system", content: systemMessage },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
        ...(typeof tileCfg.temperature === "number" ? { temperature: tileCfg.temperature } : {}),
      }),
    );

    const contentTokens = Math.ceil(
      (res.choices[0].message.content || "").length / 4,
    );
    await trackUsage(analysisModel, estimatedTokens + contentTokens);

    const json = JSON.parse(res.choices[0].message.content || "{}");
    return {
      summary: json.summary || "No summary available",
      semanticDescription:
        json.semanticDescription || json.summary || "No description",
      dependencies: json.dependencies || [],
      logicTags: json.logicTags || [],
      searchKeywords: json.searchKeywords || [],
      relatedObjects: json.relatedObjects || [],
    };
  } catch (e) {
    console.error("Analysis Failed", e);
    return {
      summary: "Analysis failed",
      semanticDescription: "",
      dependencies: [],
      logicTags: [],
      searchKeywords: [],
      relatedObjects: [],
    };
  }
}

/**
 * Thin wrapper to index a single pre-chunked text blob into a target index,
 * reusing the existing embed + upload pipeline.
 *
 * Used for flows that already produced their own text chunks (e.g. customer
 * internal notes) and do not need AL parsing, PII scrubbing, hash-based
 * incremental sync or deep semantic analysis.
 *
 * Ensures the index exists, creates the embedding via Azure OpenAI with
 * retry/backoff, and uploads the document (with `indexed_at`) using the
 * batched upload helper.
 */
export async function indexTextContent(opts: {
  indexName: string;
  content: string;
  metadataSource: string;
  metadataType: string;
  metadataObject?: string | null;
}): Promise<string | null> {
  const { indexName, content, metadataSource, metadataType, metadataObject } = opts;

  if (!content || !content.trim()) return null;

  // 1) Ensure index exists (idempotent, uses shared schema).
  await ensureIndexExists(() => {}, indexName);

  // 2) Initialize Azure OpenAI client (Foundry-hosted)
  const openai = new AzureOpenAI({
    apiKey: AZURE_OPENAI_KEY,
    endpoint: AZURE_OPENAI_ENDPOINT,
    apiVersion: API_VERSION,
  });

  // 3) Embed (limit input size like other callers).
  const embInput = content.slice(0, 8000);
  const embRes = await withRetry(() =>
    openai.embeddings.create({
      model: EMBEDDING_DEPLOYMENT,
      input: embInput,
    }),
  );
  await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(embInput.length / 4));

  // 4) Upload through the same batched pipeline.
  const searchClient = new SearchClient(
    SEARCH_ENDPOINT,
    indexName,
    new AzureKeyCredential(SEARCH_KEY),
  );

  const id = uuidv4();
  await uploadInBatches(
    searchClient,
    [
      {
        id,
        content,
        content_vector: embRes.data[0].embedding,
        metadata_source: metadataSource,
        metadata_object: metadataObject ?? null,
        metadata_type: metadataType,
        // No PII scrubbing is performed for internal notes / pre-chunked text,
        // so flag the chunk accordingly to stay consistent with indexContent.
        metadata_pii_scrubbed: false,
        indexed_at: new Date().toISOString(),
      },
    ],
    100,
    () => {},
  );
  return id;
}

// Inner function to handle content indexing (avoid duplicating for Zip vs Single)
export async function indexContent(
  file: {
    name: string;
    content: string | Buffer;
    type: string;
    repoUrl?: string;
  },
  useSemanticAnalysis: boolean,
  sendLog: (msg: string, status?: "processing" | "success" | "error") => void,
  searchClient: SearchClient<any>,
) {
  const tileCfg = await resolveTileAiConfig('knowledge');
  if (!tileCfg.enabled) throw new TileAiDisabledError('knowledge');
  const summaryModel = tileCfg.modelIsExplicit ? tileCfg.model : ANALYSIS_DEPLOYMENT;

  const openai = new AzureOpenAI({
    apiKey: AZURE_OPENAI_KEY,
    endpoint: AZURE_OPENAI_ENDPOINT,
    apiVersion: API_VERSION,
  });

  const chunksToUpload: any[] = [];

  // 1. Text Extraction & PII Scrubbing
  let rawText = "";

  if (file.type === "pdf") {
    try {
      // Explicitly require the lib file to avoid any index.js weirdness
      // and use v1.1.1 logic
      const pdf = require("pdf-parse/lib/pdf-parse.js");

      sendLog(`  > [PDF] Parser loaded (v1.1.1 lib).`);

      let buffer: Buffer;
      if (Buffer.isBuffer(file.content)) {
        buffer = file.content;
        sendLog(`  > [PDF] Input is Buffer (length: ${buffer.length})`);
      } else if (typeof file.content === "string") {
        buffer = Buffer.from(file.content);
        sendLog(
          `  > [PDF] Input is String, converted to Buffer (length: ${buffer.length})`,
        );
      } else {
        buffer = Buffer.from(file.content);
        sendLog(
          `  > [PDF] Input is Unknown (${typeof file.content}), trying conversion (length: ${buffer.length})`,
        );
      }

      if (buffer.length === 0) {
        throw new Error("Buffer is empty");
      }

      // v1.1.1 default render is usually fine for text
      const data = await pdf(buffer);

      rawText = data.text;
      sendLog(
        `  > [PDF] Extracted ${rawText.length} characters from ${data.numpages} pages.`,
      );
    } catch (e) {
      sendLog(`  x [PDF] extraction failed: ${e}`);
      console.error("PDF Parsing Error", e);
      return; // Skip indexing this file
    }
  } else {
    const ext = extOf(file.name);
    if (ext === ".xlsx" || ext === ".xlsm") {
      try {
        const r = await extractExcelText(toBuffer(file.content));
        rawText = r.text;
        sendLog(`  > [Excel] Extracted ${rawText.length} chars from ${r.sheetCount} sheets, ${r.rowCount} rows.`);
      } catch (e: any) {
        sendLog(`  x [Excel] extraction failed: ${e?.message ?? e}`);
        return;
      }
    } else if (ext === ".csv") {
      rawText =
        typeof file.content === "string" ? file.content : file.content.toString("utf-8");
      sendLog(`  > [CSV] Using raw text (${rawText.length} chars).`);
    } else if (ext === ".docx") {
      try {
        const r = await extractDocxText(toBuffer(file.content));
        rawText = r.text;
        sendLog(`  > [DOCX] Extracted ${rawText.length} chars${r.warnings.length ? ` (${r.warnings.length} warnings)` : ""}.`);
      } catch (e: any) {
        sendLog(`  x [DOCX] extraction failed: ${e?.message ?? e}`);
        return;
      }
    } else if (IMAGE_EXTENSIONS.has(ext)) {
      try {
        const r = await extractImageText(toBuffer(file.content), IMAGE_CONTENT_TYPES[ext] ?? "application/octet-stream");
        rawText = r.text;
        sendLog(`  > [Image/OCR] Azure Document Intelligence extracted ${rawText.length} chars from ${r.pageCount} page(s).`);
        if (!rawText) {
          sendLog(`  x [Image/OCR] No text recognized — skipping.`);
          return;
        }
      } catch (e: any) {
        sendLog(`  x [Image/OCR] extraction failed: ${e?.message ?? e}`);
        return;
      }
    } else {
      rawText =
        typeof file.content === "string"
          ? file.content
          : file.content.toString("utf-8");
    }
  }

  const { scrubbedText, hygiene } = scrubPII(rawText);
  if (hygiene.containsSensitiveData) {
    sendLog(`  > [PII] Scrubbed sensitive data from ${file.name}`);
  } else {
    sendLog(`  > [PII] No sensitive data found.`);
  }

  // --- INCREMENTAL SYNC (COST CONTROL) ---
  // We include a version suffix so that if we change chunking logic/parsing code,
  // we can increment this version to force re-indexing of all files.
  const INGESTION_VERSION = "v4_raw_content_code_chunker";

  const crypto = require("crypto");
  const contentHash = crypto
    .createHash("sha256")
    .update(scrubbedText + INGESTION_VERSION)
    .digest("hex");

  sendLog(
    `  > [Sync] Checking hash for ${file.name} (v: ${INGESTION_VERSION})...`,
  );
  try {
    const existingDocs = await searchClient.search("*", {
      filter: `metadata_source eq '${file.name.replace(/'/g, "''")}' and metadata_hash eq '${contentHash}'`,
      top: 1,
      select: ["id"],
    });

    let alreadyExists = false;
    sendLog(`  > [Sync] Query executed. Iterating results...`);
    for await (const result of existingDocs.results) {
      alreadyExists = true;
      break;
    }

    if (alreadyExists) {
      sendLog(`  > [Sync] File unchanged (Hash match). Skipping.`);
      return;
    }
    sendLog(`  > [Sync] New or changed file. Proceeding...`);
  } catch (e: any) {
    sendLog(`  > [Sync] Hash check warning: ${e.message}`);
    console.warn("Hash check failed", e);
  }

  // --- CLEANUP: Delete old chunks BEFORE processing ---
  // This allows us to start fresh and ensures garbage is removed even if parsing fails later
  try {
    const docsToDelete: any[] = [];
    // Ensure we find ALL chunks for this source
    const oldDocs = await searchClient.search("*", {
      filter: `metadata_source eq '${file.name.replace(/'/g, "''")}'`,
      select: ["id"],
      top: 5000,
    });
    for await (const doc of oldDocs.results)
      docsToDelete.push({ id: (doc.document as any).id });

    if (docsToDelete.length > 0) {
      sendLog(
        `  > [Cleanup] Removing ${docsToDelete.length} existing chunks before re-indexing...`,
      );
      // Delete in batches of 1000
      for (let i = 0; i < docsToDelete.length; i += 1000) {
        await searchClient.deleteDocuments(docsToDelete.slice(i, i + 1000));
      }
      sendLog(`  > [Cleanup] Complete.`);
    }
  } catch (e) {
    console.warn("Cleanup failed", e);
    sendLog(`  > [Cleanup] Warning: Failed to clean old chunks: ${e}`);
  }

  // 2. Identify Type & Parse
  const isAppJson = file.name.endsWith("app.json");
  const isAL = file.name.endsWith(".al");

  // 3. AI Analysis (Macro-Level)
  let aiMeta: any = { summary: "", dependencies: [], logicTags: [] };
  if (
    useSemanticAnalysis &&
    (isAL || file.type === "pdf") &&
    rawText.length < 50000
  ) {
    sendLog(`  > [AI] Deep Semantic Research (${ANALYSIS_DEPLOYMENT})...`);
    aiMeta = await performDeepAnalysis(file.name, scrubbedText, openai);
    sendLog(`  > [AI] Analysis complete.`);
  }

  // Helper to add hash, repo & freshness timestamp
  const addMeta = (chunk: any) => ({
    ...chunk,
    metadata_hash: contentHash,
    metadata_repo_url: file.repoUrl || null,
    indexed_at: new Date().toISOString(),
  });

  // 4. Special Handling: App.json
  if (isAppJson) {
    const appData = parseAppJson(scrubbedText);
    if (appData) {
      sendLog(`  > [DepGraph] Found App: ${appData.appName}`);
      const overviewText = `APP MANIFEST: ${appData.appName}\nPublisher: ${appData.publisher}\nDependencies: ${appData.dependencies.map((d) => d.name).join(", ")}`;
      const emb = await withRetry(() =>
        openai.embeddings.create({
          model: EMBEDDING_DEPLOYMENT,
          input: overviewText,
        }),
      );
      await trackUsage(
        EMBEDDING_DEPLOYMENT,
        Math.ceil(overviewText.length / 4),
      );

      chunksToUpload.push(
        addMeta({
          id: uuidv4(),
          content: overviewText,
          content_vector: emb.data[0].embedding,
          metadata_source: file.name,
          metadata_object: "AppManifest",
          metadata_type: "dependency_graph",
          metadata_dependencies: appData.dependencies.map((d) => d.id),
        }),
      );
    }
  }

  // 5. Handling AL Code (V3: Full-File + Structured Chunks)
  if (isAL) {
    const alData = parseALFile(scrubbedText, file.name);
    sendLog(
      `  > [AL-Parser V3] Object: ${alData.objectInfo?.type || "unknown"} "${alData.objectInfo?.name || file.name}"`,
    );
    sendLog(
      `  > [AL-Parser V3] Chunks: ${alData.chunks.length} (incl. full_file), Fields: ${alData.tableFields?.length || 0} table, ${alData.pageFields?.length || 0} page`,
    );

    // 5.0 Symbol-Index (parallel to chunks). Populates `symbols-<customer>`
    // with deterministic symbols for tool-based retrieval / verification.
    // Failures here must not break chunk ingestion — the symbol index is an
    // enhancement on top of the existing RAG flow.
    //
    // Using `scrubbedText` (post PII-scrub) is safe: al-symbols' sanitize
    // strips all string literals and comments before structural parsing, so
    // PII substitutions inside strings can't affect symbol extraction.
    //
    // `file.name` is used as the symbol `file_path`. For ZIP ingests this is
    // `${zipName}/${entryName}` (see zip-handling branch below) — re-uploading
    // the same repo under a different zip name produces parallel symbols under
    // two different file_paths until we add repo-relative path normalization.
    try {
      const symbolsIndex = symbolsIndexNameFromCustomerIndex(searchClient.indexName);
      // Skip symbol extraction entirely when ingesting into a non-customer
      // index (global patterns, bc-expert-index, etc.) — symbols-* is a
      // per-customer companion, not a shared/global concept.
      if (symbolsIndex) {
        const symbols = extractSymbols(scrubbedText, file.name);
        if (symbols.length > 0) {
          if (!ensuredSymbolsIndexes.has(symbolsIndex)) {
            await ensureSymbolsIndexExists(symbolsIndex);
            ensuredSymbolsIndexes.add(symbolsIndex);
          }
          const result = await indexSymbolsForFile(symbolsIndex, file.name, symbols);
          sendLog(
            `  > [Symbol-Index] ${symbols.length} symbols → ${symbolsIndex}` +
              (result.deleted > 0 ? ` (replaced ${result.deleted} stale)` : ""),
          );
        }
      }
    } catch (e: any) {
      sendLog(`  > [Symbol-Index] skipped (${e.message})`, "error");
    }

    if (aiMeta.summary) {
      const overviewText = `OBJECT OVERVIEW: ${file.name}\nLogic Tags: ${aiMeta.logicTags.join(", ")}\n\n${aiMeta.semanticDescription}\n\n[SEARCH METADATA]\nKeywords: ${aiMeta.searchKeywords.join(", ")}\nRelated: ${aiMeta.relatedObjects.join(", ")}\nSummary: ${aiMeta.summary}`;
      const emb = await withRetry(() =>
        openai.embeddings.create({
          model: EMBEDDING_DEPLOYMENT,
          input: overviewText,
        }),
      );
      await trackUsage(
        EMBEDDING_DEPLOYMENT,
        Math.ceil(overviewText.length / 4),
      );
      chunksToUpload.push(
        addMeta({
          id: uuidv4(),
          content: overviewText,
          content_vector: emb.data[0].embedding,
          metadata_source: file.name,
          metadata_object: alData.objectInfo?.name || "Unknown",
          metadata_type: "semantic_summary",
          metadata_dependencies: aiMeta.dependencies,
          metadata_logic_tags: aiMeta.logicTags, // Pass tags for semantic filtering
        }),
      );
    }

    for (const [idx, chunk] of alData.chunks.entries()) {
      // Determine content to embed and store based on chunk type
      let contentToEmbed = chunk.code;
      let contentToStore = chunk.code;

      // Handle different chunk types
      if (chunk.type === "full_file") {
        // Full file: create searchable header + limited content for embedding
        const header = `COMPLETE AL FILE: ${file.name}\nObject: ${alData.objectInfo?.type} ${alData.objectInfo?.id} "${alData.objectInfo?.name}"\nTotal Lines: ${chunk.lineEnd}\n\n`;
        contentToStore = header + chunk.code;
        // For embedding, use header + truncated code to stay within limits
        contentToEmbed = header + chunk.code.slice(0, 6000);
        sendLog(
          `    > [Full-File] Indexing complete file (${chunk.lineEnd} lines)`,
        );
      } else if (chunk.type === "procedure_logic") {
        // Enrich procedure chunks with context
        contentToStore = enrichChunk(
          chunk,
          alData.objectHeader,
          alData.globalVars,
        );
        contentToEmbed = contentToStore;

        // 5a. Recursive Summarization for Large Procedures
        if (chunk.isLarge) {
          sendLog(
            `    > [AI] Summarizing large procedure: ${chunk.signature?.substring(0, 50)}...`,
          );
          try {
            const estTokens = Math.ceil(
              contentToEmbed.slice(0, 15000).length / 4,
            );
            await checkQuota(estTokens);

            const summaryRes = await withRetry(() =>
              openai.chat.completions.create({
                model: summaryModel,
                messages: [
                  {
                    role: "system",
                    content:
                      "Summarize the following AL procedure logic in 1-2 concise technical sentences. Focus on data modifications and critical validations.",
                  },
                  { role: "user", content: contentToEmbed.slice(0, 15000) },
                ],
                ...(typeof tileCfg.temperature === "number" ? { temperature: tileCfg.temperature } : {}),
              }),
            );

            await trackUsage(
              summaryModel,
              estTokens +
                Math.ceil(
                  (summaryRes.choices[0].message.content || "").length / 4,
                ),
            );

            const summaryText = `SUMMARY (Large Procedure): ${chunk.signature}\n\n${summaryRes.choices[0].message.content}`;
            const summaryEmb = await withRetry(() =>
              openai.embeddings.create({
                model: EMBEDDING_DEPLOYMENT,
                input: summaryText,
              }),
            );
            await trackUsage(
              EMBEDDING_DEPLOYMENT,
              Math.ceil(summaryText.length / 4),
            );

            chunksToUpload.push(
              addMeta({
                id: uuidv4(),
                content: summaryText,
                content_vector: summaryEmb.data[0].embedding,
                metadata_source: file.name,
                metadata_object: alData.objectInfo?.name || "Unknown",
                metadata_type: "recursive_summary",
                metadata_line_start: chunk.lineStart,
                metadata_line_end: chunk.lineEnd,
              }),
            );
          } catch (e) {
            console.warn("Recursive summarization failed", e);
          }
        }
      } else {
        // For table_fields, page_layout, report_dataset, query_definition
        // These are already formatted nicely by the parser
        sendLog(`    > [${chunk.type}] Indexing structured content`);
      }

      // Create embedding (limit input size)
      const embInput = contentToEmbed.slice(0, 8000);
      const embRes = await withRetry(() =>
        openai.embeddings.create({
          model: EMBEDDING_DEPLOYMENT,
          input: embInput,
        }),
      );
      await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(embInput.length / 4));

      chunksToUpload.push(
        addMeta({
          id: uuidv4(),
          content: contentToStore,
          content_raw: chunk.type === "full_file" ? chunk.code : undefined,
          content_vector: embRes.data[0].embedding,
          metadata_source: file.name,
          metadata_object: alData.objectInfo?.name || "Unknown",
          metadata_type: chunk.type as string,
          metadata_line_start: chunk.lineStart,
          metadata_line_end: chunk.lineEnd,
        }),
      );
    }

    // 5b. Index FlowFields logic
    if (alData.flowFields && alData.flowFields.length > 0) {
      sendLog(
        `    > [AL-Parser] Found ${alData.flowFields.length} FlowFields.`,
      );
      for (const ff of alData.flowFields) {
        const ffContent = `FLOWFIELD DEFINITION\nObject: ${alData.objectInfo?.name}\nField: ${ff.name} (ID: ${ff.id})\nComputation Logic: ${ff.formula}`;
        const embRes = await withRetry(() =>
          openai.embeddings.create({
            model: EMBEDDING_DEPLOYMENT,
            input: ffContent,
          }),
        );
        await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(ffContent.length / 4));

        chunksToUpload.push(
          addMeta({
            id: uuidv4(),
            content: ffContent,
            content_vector: embRes.data[0].embedding,
            metadata_source: file.name,
            metadata_object: alData.objectInfo?.name || "Unknown",
            metadata_type: "flowfield_logic",
          }),
        );
      }
    }
  } else if (!isAppJson) {
    // 6. Generic Files (Text, PDF, Code, etc.)

    if (!rawText || rawText.trim().length === 0) {
      sendLog(`  > [Skipped] No text content extracted for ${file.name}.`);
      return;
    }

    // Route code files to language-aware chunker
    if (isCodeFile(file.name)) {
      sendLog(`  > [Code] Using language-aware chunker for ${file.name}`);
      const codeChunks = chunkCodeFile(scrubbedText, file.name);
      sendLog(`  > [Code] ${codeChunks.length} chunks (${codeChunks.filter(c => c.type === 'function').length} functions, ${codeChunks.filter(c => c.type === 'class').length} classes)`);

      for (const [idx, chunk] of codeChunks.entries()) {
        let contentToEmbed = chunk.code;
        let contentToStore = chunk.code;

        if (chunk.type === "full_file") {
          const header = `COMPLETE CODE FILE: ${file.name}\nLanguage: ${chunk.language}\nTotal Lines: ${chunk.lineEnd}\n\n`;
          contentToStore = header + chunk.code;
          contentToEmbed = header + chunk.code.slice(0, 6000);
        } else {
          const header = `// File: ${file.name} (${chunk.language})\n// ${chunk.signature || ""}\n\n`;
          contentToStore = header + chunk.code;
          contentToEmbed = contentToStore;
        }

        const embInput = contentToEmbed.slice(0, 8000);
        const embRes = await withRetry(() =>
          openai.embeddings.create({
            model: EMBEDDING_DEPLOYMENT,
            input: embInput,
          }),
        );
        await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(embInput.length / 4));

        chunksToUpload.push(
          addMeta({
            id: uuidv4(),
            content: contentToStore,
            content_raw: chunk.type === "full_file" ? chunk.code : undefined,
            content_vector: embRes.data[0].embedding,
            metadata_source: file.name,
            metadata_object: chunk.signature?.split("(")[0]?.split(" ").pop() || "Code",
            metadata_type: chunk.type === "function" ? "procedure_logic" : chunk.type,
            metadata_line_start: chunk.lineStart,
            metadata_line_end: chunk.lineEnd,
          }),
        );
      }
    } else {
      // Non-code generic files (text, PDF, markdown, etc.)
      const texts = chunkText(scrubbedText, 1500, 200);
      sendLog(
        `  > [Generic] Chunking complete. ${texts.length} chunks to process.`,
      );

      // Also store a full_file chunk for complete retrieval
      const fullFileEmb = await withRetry(() =>
        openai.embeddings.create({
          model: EMBEDDING_DEPLOYMENT,
          input: `File: ${file.name}\n\n${scrubbedText.slice(0, 6000)}`,
        }),
      );
      await trackUsage(EMBEDDING_DEPLOYMENT, Math.ceil(Math.min(scrubbedText.length, 6000) / 4));

      chunksToUpload.push(
        addMeta({
          id: uuidv4(),
          content: `COMPLETE FILE: ${file.name}\n\n${scrubbedText}`,
          content_raw: scrubbedText,
          content_vector: fullFileEmb.data[0].embedding,
          metadata_source: file.name,
          metadata_object: "Document",
          metadata_type: "full_file",
          metadata_line_start: 1,
          metadata_line_end: scrubbedText.split("\n").length,
        }),
      );

      const BATCH_SIZE = 50;
      let batchBuffer: any[] = [];

      for (const [idx, t] of texts.entries()) {
        const combinedText = `File: ${file.name}\n\n${t}`;

        if (idx % 20 === 0) {
          sendLog(`  > [Generic] Processing chunk ${idx + 1}/${texts.length}...`);
        }

        try {
          const embRes = await withRetry(() =>
            openai.embeddings.create({
              model: EMBEDDING_DEPLOYMENT,
              input: combinedText,
            }),
          );
          await trackUsage(
            EMBEDDING_DEPLOYMENT,
            Math.ceil(combinedText.length / 4),
          );

          batchBuffer.push(
            addMeta({
              id: uuidv4(),
              content: combinedText,
              content_vector: embRes.data[0].embedding,
              metadata_source: file.name,
              metadata_object: "Document",
              metadata_type: "documentation_text",
              metadata_pii_scrubbed: hygiene.piiScrubbed,
            }),
          );

          if (batchBuffer.length >= BATCH_SIZE) {
            await uploadInBatches(searchClient, batchBuffer, BATCH_SIZE, sendLog);
            batchBuffer = [];
          }
        } catch (e: any) {
          sendLog(`  x [Generic] Error embedding chunk ${idx}: ${e.message}`);
          console.error("Embedding failed", e);
        }
      }

      if (batchBuffer.length > 0) {
        await uploadInBatches(searchClient, batchBuffer, BATCH_SIZE, sendLog);
      }

      sendLog(`  > [Generic] All chunks prepared and uploaded.`);
    }
  }

  // Upload
  if (chunksToUpload.length > 0) {
    // Cleanup already done at start of function
    await uploadInBatches(searchClient, chunksToUpload, 100, sendLog);
  }
}
async function indexZipFromDisk(
  filePath: string,
  originalFilename: string,
  useDeepAnalysis: boolean,
  sendLog: (msg: string) => void,
  searchClient: SearchClient<any>,
) {
  // Initialize Azure OpenAI client (Foundry-hosted) for embeddings
  const openai = new AzureOpenAI({
    apiKey: AZURE_OPENAI_KEY,
    endpoint: AZURE_OPENAI_ENDPOINT,
    apiVersion: API_VERSION,
  });

  return new Promise<void>((resolve, reject) => {
    const fileList: string[] = [];

    yauzl.open(filePath, { lazyEntries: true }, async (err, zipfile) => {
      if (err) return reject(err);

      sendLog(
        `Opened ZIP stream for ${originalFilename}. Entry count: ${zipfile.entryCount}`,
      );

      zipfile.readEntry();

      zipfile.on("entry", (entry) => {
        if (/\/$/.test(entry.fileName)) {
          zipfile.readEntry();
        } else {
          const ext = "." + entry.fileName.split(".").pop()?.toLowerCase();
          if (!VALID_EXTENSIONS.includes(ext)) {
            zipfile.readEntry();
            return;
          }

          fileList.push(entry.fileName);

          zipfile.openReadStream(entry, async (err, readStream) => {
            if (err) return reject(err);

            const chunks: any[] = [];
            readStream.on("data", (chunk) => chunks.push(chunk));
            readStream.on("end", async () => {
              const contentBuffer = Buffer.concat(chunks);
              const content = contentBuffer.toString("utf-8");

              const validEntryName = entry.fileName.startsWith("/")
                ? entry.fileName.substring(1)
                : entry.fileName;
              const namespacedName = `${originalFilename}/${validEntryName}`;

              try {
                await indexContent(
                  {
                    name: namespacedName,
                    content: content,
                    type: ext!.substring(1),
                    repoUrl: undefined,
                  },
                  useDeepAnalysis,
                  sendLog,
                  searchClient,
                );
              } catch (e) {
                console.error(`Failed to index ${entry.fileName}`, e);
                sendLog(`Error indexing ${entry.fileName}: ${e}`);
              }

              zipfile.readEntry();
            });
          });
        }
      });

      zipfile.on("end", async () => {
        // Create project_index chunk after all files are processed
        if (fileList.length > 0) {
          sendLog(
            `Creating project index for ${originalFilename} with ${fileList.length} files...`,
          );

          const projectIndexContent = `PROJECT INDEX: ${originalFilename}
Total Files: ${fileList.length}
File Types: ${[...new Set(fileList.map((f) => f.split(".").pop()))].join(", ")}

Files in this project:
${fileList.map((f) => `- ${f}`).join("\n")}`;

          try {
            const embRes = await openai.embeddings.create({
              model: EMBEDDING_DEPLOYMENT,
              input: projectIndexContent.slice(0, 8000),
            });
            await trackUsage(
              EMBEDDING_DEPLOYMENT,
              Math.ceil(projectIndexContent.length / 4),
            );

            await searchClient.uploadDocuments([
              {
                id: uuidv4(),
                content: projectIndexContent,
                content_vector: embRes.data[0].embedding,
                metadata_source: originalFilename,
                metadata_object: "ProjectIndex",
                metadata_type: "project_index",
                indexed_at: new Date().toISOString(),
              },
            ]);
            sendLog(`Project index created.`);
          } catch (e) {
            console.warn("Failed to create project index", e);
          }
        }
        resolve();
      });

      zipfile.on("error", (err) => reject(err));
    });
  });
}

// Core Indexing Function (V2 Pipeline)
export async function indexFile(
  file: File | { name: string; path: string },
  useDeepAnalysis: boolean = false,
  sendLog: (msg: string) => void,
  indexName: string = INDEX_NAME,
) {
  sendLog(`Processing ${file.name} for index '${indexName}'...`);

  // 1. Ensure Index Exists (Idempotent)
  await ensureIndexExists(sendLog, indexName);
  const searchClient = new SearchClient(
    SEARCH_ENDPOINT,
    indexName,
    new AzureKeyCredential(SEARCH_KEY),
  );

  // CHECK IF FILE PATH (Stream-to-Disk Mode)
  if ("path" in file) {
    if (file.name.toLowerCase().endsWith(".zip")) {
      await indexZipFromDisk(
        file.path,
        file.name,
        useDeepAnalysis,
        sendLog,
        searchClient,
      );
      return;
    } else {
      // Single file from disk
      const buffer = await fs.promises.readFile(file.path);
      const virtualFile = {
        name: file.name,
        content: buffer,
        type: file.name.split(".").pop() || "unknown",
        repoUrl: undefined,
      };
      await indexContent(virtualFile, useDeepAnalysis, sendLog, searchClient);
      return;
    }
  }

  // ORIGINAL MODE (InMemory File Object)
  const buffer = Buffer.from(await (file as File).arrayBuffer());

  if (file.name.endsWith(".zip")) {
    // Unzip and process
    const zip = new AdmZip(buffer);
    const zipEntries = zip.getEntries();
    sendLog(`Found ${zipEntries.length} entries in ZIP.`);

    const limit = pLimit(5); // Concurrency Limit: 5 files at a time

    const tasks = zipEntries
      .map((entry) => {
        if (
          entry.isDirectory ||
          !VALID_EXTENSIONS.includes("." + entry.name.split(".").pop())
        )
          return null;

        return limit(async () => {
          const content = entry.getData().toString("utf-8");
          // Namespace the file: ZIPNAME / FOLDER / FILENAME
          const validEntryName = entry.entryName.startsWith("/")
            ? entry.entryName.substring(1)
            : entry.entryName;
          const namespacedName = `${file.name}/${validEntryName}`;

          const virtualFile = {
            name: namespacedName,
            content: content,
            type: entry.name.split(".").pop() || "unknown",
            repoUrl: undefined,
          };
          await indexContent(
            virtualFile,
            useDeepAnalysis,
            sendLog,
            searchClient,
          );
        });
      })
      .filter((t) => t !== null);

    await Promise.all(tasks);
  } else {
    // Single File
    const virtualFile = {
      name: file.name,
      content: buffer,
      type: file.name.split(".").pop() || "unknown",
      repoUrl: undefined, // Single files don't have a direct repoUrl in this context
    };
    await indexContent(virtualFile, useDeepAnalysis, sendLog, searchClient);
  }
}

/**
 * V2 Chunk Index Schema Definition.
 * Shared constant so other modules (e.g. IndexManager) can reuse the same schema
 * when provisioning customer-specific indices.
 */
export const CHUNK_INDEX_FIELDS: any[] = [
  { name: "id", type: "Edm.String", key: true, filterable: true },
  { name: "content", type: "Edm.String", searchable: true },
  {
    name: "content_vector",
    type: "Collection(Edm.Single)",
    searchable: true,
    vectorSearchDimensions: 3072,
    vectorSearchProfileName: "my-vector-profile",
  },
  {
    name: "metadata_source",
    type: "Edm.String",
    filterable: true,
    facetable: true,
  },
  {
    name: "metadata_object",
    type: "Edm.String",
    filterable: true,
    facetable: true,
  },
  {
    name: "metadata_type",
    type: "Edm.String",
    filterable: true,
    facetable: true,
  },
  {
    name: "metadata_dependencies",
    type: "Collection(Edm.String)",
    filterable: true,
  },
  {
    name: "metadata_logic_tags",
    type: "Collection(Edm.String)",
    filterable: true,
    facetable: true,
  }, // [NEW] Semantic Tags
  { name: "metadata_pii_scrubbed", type: "Edm.Boolean", filterable: true },
  { name: "metadata_hash", type: "Edm.String", filterable: true },
  { name: "metadata_repo_url", type: "Edm.String", filterable: true },
  { name: "metadata_line_start", type: "Edm.Int32", filterable: true },
  { name: "metadata_line_end", type: "Edm.Int32", filterable: true },
  { name: "content_raw", type: "Edm.String", searchable: false, filterable: false, retrievable: true },
  {
    name: "indexed_at",
    type: "Edm.DateTimeOffset",
    filterable: true,
    sortable: true,
    retrievable: true,
    facetable: false,
  },
];

export async function ensureIndexExists(
  sendLog: (msg: string) => void,
  indexName: string = INDEX_NAME,
) {
  try {
    const indexClient = new SearchIndexClient(
      SEARCH_ENDPOINT,
      new AzureKeyCredential(SEARCH_KEY),
    );

    // V2 Schema Definition (shared, see CHUNK_INDEX_FIELDS)
    const newFields: any[] = CHUNK_INDEX_FIELDS;

    let indexDef: SearchIndex;

    try {
      // 1. Try to get existing index
      const existingIndex = await indexClient.getIndex(indexName);
      // sendLog(`Index '${indexName}' found. Merging schema...`);

      // 2. Merge Fields
      const existingFieldNames = new Set(
        existingIndex.fields.map((f) => f.name),
      );
      const mergedFields = [...existingIndex.fields];

      for (const field of newFields) {
        if (!existingFieldNames.has(field.name)) {
          sendLog(
            `Schema Update: Adding new field '${field.name}' to '${indexName}'...`,
          );
          mergedFields.push(field);
        }
      }

      indexDef = {
        ...existingIndex,
        fields: mergedFields,
        // Ensure vector search config is present (Azure allows adding this if missing)
        vectorSearch: existingIndex.vectorSearch || {
          algorithms: [{ name: "my-hnsw-algo", kind: "hnsw" }],
          profiles: [
            {
              name: "my-vector-profile",
              algorithmConfigurationName: "my-hnsw-algo",
            },
          ],
        },
        semanticSearch: existingIndex.semanticSearch || {
          configurations: [
            {
              name: "default",
              prioritizedFields: {
                titleField: { name: "metadata_object" },
                contentFields: [{ name: "content" }],
                keywordsFields: [
                  { name: "metadata_type" },
                  { name: "metadata_logic_tags" },
                ],
              },
            },
          ],
        },
      };
    } catch (e: any) {
      if (e.statusCode === 404) {
        // 3. Create New if not exists
        sendLog(`Index '${indexName}' not found. Creating new V2 index...`);
        indexDef = {
          name: indexName,
          fields: newFields,
          vectorSearch: {
            algorithms: [{ name: "my-hnsw-algo", kind: "hnsw" }],
            profiles: [
              {
                name: "my-vector-profile",
                algorithmConfigurationName: "my-hnsw-algo",
              },
            ],
          },
          semanticSearch: {
            configurations: [
              {
                name: "default",
                prioritizedFields: {
                  titleField: { name: "metadata_object" },
                  contentFields: [{ name: "content" }],
                },
              },
            ],
          },
        };
      } else {
        throw e;
      }
    }

    await indexClient.createOrUpdateIndex(indexDef);
    // sendLog(`Index '${indexName}' check/update complete.`);
  } catch (e: any) {
    sendLog(`Warning: Index update failed: ${e.message}`);
    // Consider aborting here if schema is critical
    if (e.message.includes("cannot be changed")) {
      sendLog(
        "CRITICAL: Schema conflict for existing field. New fields might not have been added.",
      );
    }
  }
}
