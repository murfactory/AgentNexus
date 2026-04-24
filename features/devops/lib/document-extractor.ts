import mammoth from "mammoth";
import { OfficeParser } from "officeparser";
import pdf from "pdf-parse";

export interface ExtractedDocument {
  filename: string;
  mimeType: string;
  textContent?: string;
  imageBase64?: string;
  error?: string;
}

export const MAX_FILES = 10;
export const MAX_TOTAL_BYTES = 30 * 1024 * 1024;

const TEXT_MIME_PREFIXES = ["text/", "application/json"];

export async function extractDocument(
  file: File
): Promise<ExtractedDocument> {
  const filename = file.name;
  const mimeType = file.type || "application/octet-stream";

  try {
    if (mimeType === "application/pdf") {
      const buf = Buffer.from(await file.arrayBuffer());
      const parsed = await pdf(buf);
      return { filename, mimeType, textContent: parsed.text };
    }
    if (
      mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const buf = Buffer.from(await file.arrayBuffer());
      const { value } = await mammoth.extractRawText({ buffer: buf });
      return { filename, mimeType, textContent: value };
    }
    if (
      mimeType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    ) {
      const buf = Buffer.from(await file.arrayBuffer());
      const ast = await OfficeParser.parseOffice(buf);
      return { filename, mimeType, textContent: ast.toText() };
    }
    if (mimeType.startsWith("image/")) {
      const buf = Buffer.from(await file.arrayBuffer());
      return { filename, mimeType, imageBase64: buf.toString("base64") };
    }
    if (TEXT_MIME_PREFIXES.some((p) => mimeType.startsWith(p)) || /\.(md|txt)$/i.test(filename)) {
      const textContent = await file.text();
      return { filename, mimeType, textContent };
    }
    return { filename, mimeType, error: `Unsupported format: ${mimeType}` };
  } catch (err) {
    return {
      filename,
      mimeType,
      error: err instanceof Error ? err.message : "Extraction failed",
    };
  }
}

export async function extractAll(files: File[]): Promise<ExtractedDocument[]> {
  if (files.length > MAX_FILES) {
    throw new Error(`Too many files (max ${MAX_FILES})`);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_TOTAL_BYTES) {
    throw new Error(`Upload too large (max ${MAX_TOTAL_BYTES / (1024 * 1024)} MB)`);
  }
  return Promise.all(files.map(extractDocument));
}

export function buildConcatenatedText(docs: ExtractedDocument[]): string {
  return docs
    .filter((d) => d.textContent)
    .map((d) => `--- DATEI: ${d.filename} ---\n${d.textContent}`)
    .join("\n\n");
}
