import { streamObject } from "ai";
import { getVercelAIModel } from "@/shared/lib/ai/ai-service";
import { ProposalSchema } from "./proposal-schema";
import { ExtractedDocument } from "./document-extractor";

const DEFAULT_MODEL = (process.env.DEVOPS_PROPOSAL_MODEL ?? "claude-sonnet-4-6") as
  | "claude-sonnet-4-6"
  | "gpt-4o";

function buildSystemPrompt(titleOnlyTestCases: boolean): string {
  return [
    "Du bist Senior Business Analyst für ERP/BC-Projekte bei RSM.",
    "Aus dem/den gegebenen Dokument(en) leitest du eine vollständige Azure-DevOps-Work-Item-Hierarchie ab.",
    "Hierarchie und Bedeutung:",
    "- Epic: strategisches Modul oder große funktionale Domäne.",
    "- Feature: konkrete Capability innerhalb eines Epics.",
    "- Requirement: klar abgrenzbares Funktions-Bundle innerhalb eines Features.",
    "- Task: konkret umsetzbare Entwicklungsaufgabe (1-3 Tage Aufwand).",
    "- Test Case: Akzeptanztest pro Task, beschreibt überprüfbares Verhalten.",
    "Titel kurz, klar, sachlich. Descriptions ausformuliert, aber knapp.",
    "Antworte in der Sprache der Dokumente.",
    titleOnlyTestCases
      ? "Für Test Cases NUR title setzen, KEINE steps oder expectedResult."
      : "Für Test Cases steps[] (step+expected) und expectedResult liefern.",
  ].join("\n");
}

function buildUserContent(
  concatenatedText: string,
  images: ExtractedDocument[]
) {
  const parts: any[] = [];
  if (concatenatedText.trim().length > 0) {
    parts.push({
      type: "text",
      text: `Inhalte der Dokumente:\n\n${concatenatedText}`,
    });
  }
  for (const img of images) {
    if (img.imageBase64) {
      parts.push({
        type: "image",
        image: `data:${img.mimeType};base64,${img.imageBase64}`,
      });
    }
  }
  parts.push({
    type: "text",
    text: "Leite daraus eine vollständige Work-Item-Struktur ab.",
  });
  return parts;
}

export function streamProposal(args: {
  concatenatedText: string;
  images: ExtractedDocument[];
  titleOnlyTestCases: boolean;
  signal?: AbortSignal;
}) {
  let model;
  try {
    model = getVercelAIModel(DEFAULT_MODEL);
  } catch (e) {
    console.warn(
      `[devops-from-document] Falling back to gpt-4o: ${(e as Error).message}`
    );
    model = getVercelAIModel("gpt-4o");
  }

  return streamObject({
    model,
    schema: ProposalSchema,
    system: buildSystemPrompt(args.titleOnlyTestCases),
    messages: [
      { role: "user", content: buildUserContent(args.concatenatedText, args.images) as any },
    ],
    abortSignal: args.signal,
  });
}
