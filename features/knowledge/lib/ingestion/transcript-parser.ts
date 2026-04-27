export interface TranscriptCue {
  speaker: string;     // "" wenn nicht identifizierbar
  startSec: number;
  endSec: number;
  text: string;
}

const TIMESTAMP_RE = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})\.(\d{3})/;
const VOICE_TAG_RE = /<v\s+([^>]+)>([\s\S]*?)<\/v>/i;
const SPEAKER_PREFIX_RE = /^([^:\n]{1,80}):\s*(.+)$/s;

function tsToSec(h: string, m: string, s: string, ms: string): number {
  return Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;
}

export function parseVtt(input: string): TranscriptCue[] {
  if (!/^WEBVTT/m.test(input)) return [];
  const lines = input.replace(/\r\n/g, "\n").split("\n");
  const cues: TranscriptCue[] = [];

  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(TIMESTAMP_RE);
    if (!m) { i++; continue; }
    const startSec = tsToSec(m[1], m[2], m[3], m[4]);
    const endSec = tsToSec(m[5], m[6], m[7], m[8]);
    i++;
    const bodyLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== "") {
      bodyLines.push(lines[i]);
      i++;
    }
    const body = bodyLines.join("\n").trim();
    if (!body) { i++; continue; }

    let speaker = "";
    let text = body;

    const voice = body.match(VOICE_TAG_RE);
    if (voice) {
      speaker = voice[1].trim();
      text = voice[2].trim();
    } else {
      const sp = body.match(SPEAKER_PREFIX_RE);
      if (sp) {
        speaker = sp[1].trim();
        text = sp[2].trim();
      }
    }

    text = text.replace(/<\/?[^>]+>/g, "").trim();

    cues.push({ speaker, startSec, endSec, text });
    i++;
  }

  return cues;
}

// ---------------------------------------------------------------------------
// Format adapters
// ---------------------------------------------------------------------------

import { extractDocxText } from "./docx-parser";

/**
 * parseDocxBuffer wraps extractDocxText and returns only the plain-text string.
 * extractDocxText already accepts a Buffer, so no temp-file write is needed.
 */
export async function parseDocxBuffer(buffer: Buffer): Promise<string> {
  const result = await extractDocxText(buffer);
  return result.text;
}

export type ParsedTranscript =
  | { kind: "vtt"; cues: TranscriptCue[]; rawText: string }
  | { kind: "plain"; rawText: string };

export async function parseTranscriptInput(args: {
  source_type: "vtt" | "docx" | "md" | "paste";
  buffer?: Buffer;          // bei file-uploads
  text?: string;            // bei paste oder bereits geparseten Eingaben
}): Promise<ParsedTranscript> {
  if (args.source_type === "vtt") {
    const raw = args.text ?? args.buffer?.toString("utf8") ?? "";
    const cues = parseVtt(raw);
    return { kind: "vtt", cues, rawText: cuesToPlain(cues, raw) };
  }
  if (args.source_type === "docx") {
    if (!args.buffer) throw new Error("docx requires buffer");
    const text = await parseDocxBuffer(args.buffer);
    return { kind: "plain", rawText: text.trim() };
  }
  // md, paste: 1:1
  const raw = args.text ?? args.buffer?.toString("utf8") ?? "";
  return { kind: "plain", rawText: raw.trim() };
}

function cuesToPlain(cues: TranscriptCue[], fallback: string): string {
  if (cues.length === 0) return fallback;
  return cues
    .map((c) => (c.speaker ? `${c.speaker}: ${c.text}` : c.text))
    .join("\n");
}
