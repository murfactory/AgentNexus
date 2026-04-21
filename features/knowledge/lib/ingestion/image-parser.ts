import DocumentIntelligence, {
  getLongRunningPoller,
  isUnexpected,
} from "@azure-rest/ai-document-intelligence";
import { AzureKeyCredential } from "@azure/core-auth";

export interface ImageExtractResult {
  text: string;
  pageCount: number;
}

/**
 * Runs Azure AI Document Intelligence (prebuilt-read) against an image or
 * scanned PDF buffer to extract plain text. Honors the Foundry-only rule —
 * Document Intelligence is part of Azure AI Services, not a third-party OCR.
 */
export async function extractImageText(
  buffer: Buffer,
  contentType: string,
): Promise<ImageExtractResult> {
  const endpoint = process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT;
  const key = process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY;
  if (!endpoint || !key) {
    throw new Error(
      "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT / _KEY nicht konfiguriert. Bild-OCR deaktiviert.",
    );
  }

  const client = DocumentIntelligence(endpoint, new AzureKeyCredential(key));

  const initial = await client
    .path("/documentModels/{modelId}:analyze", "prebuilt-read")
    .post({
      contentType: "application/json",
      body: {
        base64Source: buffer.toString("base64"),
      },
      queryParameters: { _overload: "analyzeDocument" },
    });

  if (isUnexpected(initial)) {
    throw new Error(
      `Document Intelligence analyze failed (${initial.status}): ${initial.body?.error?.message ?? "unknown"}`,
    );
  }

  const poller = getLongRunningPoller(client, initial);
  const result = await poller.pollUntilDone();
  const analyze = (result.body as { analyzeResult?: { content?: string; pages?: unknown[] } } | undefined)
    ?.analyzeResult;

  const text = (analyze?.content ?? "").trim();
  const pageCount = Array.isArray(analyze?.pages) ? analyze!.pages!.length : 0;

  void contentType;

  return { text, pageCount };
}
