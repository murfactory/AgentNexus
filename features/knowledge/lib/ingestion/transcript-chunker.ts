import type { TranscriptCue } from "./transcript-parser";

export interface SpeakerChunk {
  content: string;
  speakers: string[];
  startSec: number;
  endSec: number;
  tokenCount: number;
}

export interface PlainChunk {
  content: string;
  tokenCount: number;
}

// Heuristic: ~1 token per 3.5 chars (tuned for GPT-4 tokenizer on German/English mix).
// Good enough for budgeting; actual cost uses Azure OpenAI tokenizer when embedding.
const CHARS_PER_TOKEN = 3.5;

export function approxTokens(s: string): number {
  return Math.ceil(s.length / CHARS_PER_TOKEN);
}

// Split a plain text string into word-level slices that each stay ≤ maxTokens.
function splitTextToTokenBudget(text: string, maxTokens: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const wordsPerSlice = Math.max(
    1,
    Math.floor((maxTokens * CHARS_PER_TOKEN) / 6), // ~6 chars/word incl. space
  );
  const slices: string[] = [];
  let i = 0;
  while (i < words.length) {
    const end = Math.min(i + wordsPerSlice, words.length);
    slices.push(words.slice(i, end).join(" "));
    i = end;
  }
  return slices;
}

export function chunkBySpeaker(
  cues: TranscriptCue[],
  opts: { minTokens: number; maxTokens: number },
): SpeakerChunk[] {
  const out: SpeakerChunk[] = [];
  let buf: TranscriptCue[] = [];

  const bufTokens = () =>
    buf.reduce((s, c) => s + approxTokens(c.speaker ? `${c.speaker}: ${c.text}` : c.text), 0);

  const emit = () => {
    if (buf.length === 0) return;
    const formatted = buf.map((c) => (c.speaker ? `${c.speaker}: ${c.text}` : c.text)).join("\n");
    const speakers = Array.from(new Set(buf.map((c) => c.speaker).filter(Boolean)));
    out.push({
      content: formatted,
      speakers,
      startSec: buf[0].startSec,
      endSec: buf[buf.length - 1].endSec,
      tokenCount: approxTokens(formatted),
    });
    buf = [];
  };

  // Emit buffer split into maxTokens-sized pieces when a single cue is enormous.
  const emitWithHardCap = () => {
    if (buf.length === 0) return;
    if (bufTokens() <= opts.maxTokens) {
      emit();
      return;
    }
    // Re-chunk buf word-by-word respecting maxTokens.
    const startSec = buf[0].startSec;
    const endSec = buf[buf.length - 1].endSec;
    const combined = buf
      .map((c) => (c.speaker ? `${c.speaker}: ${c.text}` : c.text))
      .join("\n");
    const speakers = Array.from(new Set(buf.map((c) => c.speaker).filter(Boolean)));
    buf = [];

    const slices = splitTextToTokenBudget(combined, opts.maxTokens);
    for (const slice of slices) {
      out.push({
        content: slice,
        speakers,
        startSec,
        endSec,
        tokenCount: approxTokens(slice),
      });
    }
  };

  for (const c of cues) {
    const sameSpeaker = buf.length === 0 || buf[buf.length - 1].speaker === c.speaker;

    if (sameSpeaker) {
      buf.push(c);
      if (bufTokens() > opts.maxTokens) emitWithHardCap();
    } else {
      // Speaker switch: emit if we have enough tokens, otherwise keep accumulating.
      if (bufTokens() >= opts.minTokens) {
        emit();
        buf.push(c);
        if (bufTokens() > opts.maxTokens) emitWithHardCap();
      } else {
        buf.push(c);
        if (bufTokens() > opts.maxTokens) emitWithHardCap();
      }
    }
  }

  emitWithHardCap();
  return out;
}

export function chunkPlainText(
  text: string,
  opts: { chunkTokens: number; overlapTokens: number },
): PlainChunk[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  // Calculate words per chunk so that the resulting slice stays ≤ chunkTokens.
  // Each word averages ~6 chars including the joining space.
  const wordsPerChunk = Math.max(
    1,
    Math.floor((opts.chunkTokens * CHARS_PER_TOKEN) / 6),
  );
  const wordsOverlap = Math.max(
    0,
    Math.floor((opts.overlapTokens * CHARS_PER_TOKEN) / 6),
  );

  const out: PlainChunk[] = [];
  let i = 0;
  while (i < words.length) {
    const end = Math.min(i + wordsPerChunk, words.length);
    const slice = words.slice(i, end).join(" ");
    out.push({ content: slice, tokenCount: approxTokens(slice) });
    if (end === words.length) break;
    i = end - wordsOverlap;
  }
  return out;
}
