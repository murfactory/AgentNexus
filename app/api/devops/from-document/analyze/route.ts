import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { extractAll, buildConcatenatedText } from "@/features/devops/lib/document-extractor";
import { streamProposal } from "@/features/devops/lib/proposal-generator";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const denied = await requireTileAccess("devops");
  if (denied) return denied;

  const form = await req.formData();
  const titleOnly = form.get("titleOnly") === "true";
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) return new Response("No files", { status: 400 });

  let docs;
  try {
    docs = await extractAll(files);
  } catch (e) {
    return new Response((e as Error).message, { status: 400 });
  }

  const skipped = docs.filter((d) => d.error);
  const extracted = docs.filter((d) => !d.error);
  const concatenatedText = buildConcatenatedText(extracted);
  const images = extracted.filter((d) => d.imageBase64);

  if (!concatenatedText && images.length === 0) {
    return new Response(
      JSON.stringify({ error: "No readable content in uploads", skipped }),
      { status: 400 }
    );
  }

  const result = streamProposal({
    concatenatedText,
    images,
    titleOnlyTestCases: titleOnly,
    signal: req.signal,
  });

  const response = result.toTextStreamResponse();
  if (skipped.length > 0) {
    response.headers.set(
      "x-skipped-files",
      JSON.stringify(skipped.map((d) => ({ filename: d.filename, error: d.error })))
    );
  }
  return response;
}
