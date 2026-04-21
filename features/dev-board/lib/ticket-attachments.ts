import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { extractDocxText } from "@/features/knowledge/lib/ingestion/docx-parser";

/**
 * One attachment retrieved from a DevOps work item, classified and either
 * base64-encoded (for image/vision input) or parsed to text (PDF, DOCX, plain).
 */
export type TicketAttachment =
  | { kind: "image"; name: string; mediaType: string; data: string /* base64 */ }
  | { kind: "text"; name: string; source: string; text: string }
  | { kind: "unsupported"; name: string; mediaType: string; reason: string };

interface RawRef {
  url: string;
  name: string;
  source: string; // "description" | "comment" | "relation"
}

const IMG_TAG_RE = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
const ATTACHMENT_URL_RE = /_apis\/wit\/attachments\/([a-f0-9-]+)/i;

function hostOf(url: string): string | null {
  try { return new URL(url).host; } catch { return null; }
}

function isDevOpsAttachmentUrl(url: string): boolean {
  return ATTACHMENT_URL_RE.test(url);
}

function guessNameFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const fileName = u.searchParams.get("fileName");
    if (fileName) return fileName;
    const m = url.match(ATTACHMENT_URL_RE);
    return m ? `attachment-${m[1].substring(0, 8)}` : "attachment";
  } catch {
    return "attachment";
  }
}

function extractFromHtml(html: string, source: string): RawRef[] {
  if (!html) return [];
  const refs: RawRef[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = IMG_TAG_RE.exec(html)) !== null) {
    const url = m[1];
    if (!isDevOpsAttachmentUrl(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    refs.push({ url, name: guessNameFromUrl(url), source });
  }
  return refs;
}

function extractRelations(workItem: any): RawRef[] {
  const rels: any[] = Array.isArray(workItem?.relations) ? workItem.relations : [];
  return rels
    .filter(r => r?.rel === "AttachedFile" && typeof r?.url === "string")
    .map(r => ({
      url: r.url,
      name: r.attributes?.name || guessNameFromUrl(r.url),
      source: "relation",
    }));
}

function classifyByMime(contentType: string, name: string): "image" | "pdf" | "docx" | "text" | "unsupported" {
  const ct = contentType.toLowerCase();
  const ext = name.toLowerCase().split(".").pop() || "";
  if (ct.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return "image";
  if (ct.includes("pdf") || ext === "pdf") return "pdf";
  if (ct.includes("officedocument.wordprocessingml") || ext === "docx") return "docx";
  if (ct.startsWith("text/") || ["txt", "md", "log", "csv"].includes(ext)) return "text";
  return "unsupported";
}

const MAX_ATTACHMENTS = 12;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;   // 5 MB per image — avoid blowing the prompt
const MAX_TEXT_CHARS = 20_000;             // Truncate parsed text per attachment

async function parsePdfToText(buffer: Buffer): Promise<string> {
  // Reuse the same pattern as knowledge-base service: require the inner lib
  // file directly to avoid pdf-parse v1's broken index.js
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require("pdf-parse/lib/pdf-parse.js");
  const result = await pdfParse(buffer);
  return (result?.text || "").trim();
}

/**
 * Collect all attachments referenced by the work item (inline images in the
 * description, attached files via relations, inline images in comments) and
 * return a normalized list the analyzer can feed directly into the LLM prompt.
 * Failures are reported as "unsupported" entries — we never throw, so a single
 * broken attachment cannot block the whole analysis.
 */
export async function collectWorkItemAttachments(params: {
  workItem: any;
  comments: { text?: string }[];
  service: AzureDevOpsService;
}): Promise<TicketAttachment[]> {
  const { workItem, comments, service } = params;

  const description = workItem?.fields?.["System.Description"] || "";
  const reproSteps = workItem?.fields?.["Microsoft.VSTS.TCM.ReproSteps"] || "";
  const ac = workItem?.fields?.["Microsoft.VSTS.Common.AcceptanceCriteria"] || "";

  const refs: RawRef[] = [
    ...extractFromHtml(description, "description"),
    ...extractFromHtml(reproSteps, "repro-steps"),
    ...extractFromHtml(ac, "acceptance-criteria"),
    ...extractRelations(workItem),
  ];

  for (const c of comments || []) {
    if (typeof c?.text === "string") refs.push(...extractFromHtml(c.text, "comment"));
  }

  // De-duplicate by URL and cap total
  const byUrl = new Map<string, RawRef>();
  for (const r of refs) if (!byUrl.has(r.url)) byUrl.set(r.url, r);
  const unique = [...byUrl.values()].slice(0, MAX_ATTACHMENTS);

  const out: TicketAttachment[] = [];
  for (const ref of unique) {
    try {
      const { buffer, contentType } = await service.downloadBinary(ref.url);
      const kind = classifyByMime(contentType, ref.name);
      if (kind === "image") {
        if (buffer.length > MAX_IMAGE_BYTES) {
          out.push({ kind: "unsupported", name: ref.name, mediaType: contentType, reason: `Bild zu groß (${Math.round(buffer.length/1024)} KB)` });
          continue;
        }
        out.push({
          kind: "image",
          name: ref.name,
          mediaType: contentType.startsWith("image/") ? contentType : "image/png",
          data: buffer.toString("base64"),
        });
      } else if (kind === "pdf") {
        const text = (await parsePdfToText(buffer)).slice(0, MAX_TEXT_CHARS);
        out.push({ kind: "text", name: ref.name, source: "pdf", text });
      } else if (kind === "docx") {
        const text = (await extractDocxText(buffer)).text.slice(0, MAX_TEXT_CHARS);
        out.push({ kind: "text", name: ref.name, source: "docx", text });
      } else if (kind === "text") {
        out.push({ kind: "text", name: ref.name, source: "plain", text: buffer.toString("utf8").slice(0, MAX_TEXT_CHARS) });
      } else {
        out.push({ kind: "unsupported", name: ref.name, mediaType: contentType, reason: "Format wird nicht analysiert" });
      }
    } catch (err: any) {
      out.push({ kind: "unsupported", name: ref.name, mediaType: "unknown", reason: err?.message || "Download fehlgeschlagen" });
    }
  }
  return out;
}

// Silence unused-variable warning in eslint for hostOf; kept for debug logging if needed later.
void hostOf;
