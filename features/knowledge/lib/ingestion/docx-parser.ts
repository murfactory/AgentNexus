import mammoth from "mammoth";

export interface DocxExtractResult {
  text: string;
  warnings: string[];
}

export async function extractDocxText(buffer: Buffer): Promise<DocxExtractResult> {
  const result = await mammoth.extractRawText({ buffer });
  return {
    text: (result.value ?? "").trim(),
    warnings: (result.messages ?? []).map((m) => m.message),
  };
}
