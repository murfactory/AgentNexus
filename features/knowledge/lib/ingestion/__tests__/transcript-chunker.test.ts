import { describe, it, expect } from "vitest";
import { chunkBySpeaker, chunkPlainText } from "../transcript-chunker";
import type { TranscriptCue } from "../transcript-parser";

const cue = (speaker: string, startSec: number, endSec: number, text: string): TranscriptCue =>
  ({ speaker, startSec, endSec, text });

const repeat = (s: string, n: number) => Array(n).fill(s).join(" ");

describe("chunkBySpeaker", () => {
  it("emits a chunk per speaker switch when buffer is large enough", () => {
    const cues: TranscriptCue[] = [
      cue("Anna", 0, 5, repeat("alpha", 60)),    // ~60 tokens
      cue("Anna", 5, 10, repeat("beta", 80)),    // ~80 tokens (140 total → over 200 threshold)
      cue("Bert", 10, 15, repeat("gamma", 50)),
      cue("Bert", 15, 20, repeat("delta", 60)),
    ];
    const chunks = chunkBySpeaker(cues, { minTokens: 200, maxTokens: 600 });
    expect(chunks).toHaveLength(2);
    expect(chunks[0].speakers).toEqual(["Anna"]);
    expect(chunks[0].startSec).toBe(0);
    expect(chunks[0].endSec).toBe(10);
    expect(chunks[1].speakers).toEqual(["Bert"]);
  });

  it("hard-caps at maxTokens even within same speaker", () => {
    const cues: TranscriptCue[] = [
      cue("Anna", 0, 100, repeat("word", 700)),
    ];
    const chunks = chunkBySpeaker(cues, { minTokens: 200, maxTokens: 600 });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    chunks.forEach((c) => expect(c.tokenCount).toBeLessThanOrEqual(600));
  });

  it("merges short consecutive speakers below minTokens", () => {
    const cues: TranscriptCue[] = [
      cue("Anna", 0, 1, "kurz"),
      cue("Bert", 1, 2, "auch kurz"),
      cue("Anna", 2, 10, repeat("longer", 220)),
    ];
    const chunks = chunkBySpeaker(cues, { minTokens: 200, maxTokens: 600 });
    expect(chunks).toHaveLength(1);
    expect(new Set(chunks[0].speakers)).toEqual(new Set(["Anna", "Bert"]));
  });
});

describe("chunkPlainText", () => {
  it("emits fixed-size chunks with overlap", () => {
    const text = repeat("hello", 1500); // ~1500 tokens
    const chunks = chunkPlainText(text, { chunkTokens: 500, overlapTokens: 50 });
    expect(chunks.length).toBeGreaterThan(2);
    chunks.forEach((c) => expect(c.tokenCount).toBeLessThanOrEqual(500 + 50));
  });

  it("returns one chunk for short input", () => {
    const text = "ein kurzer Satz.";
    const chunks = chunkPlainText(text, { chunkTokens: 500, overlapTokens: 50 });
    expect(chunks).toHaveLength(1);
  });
});
