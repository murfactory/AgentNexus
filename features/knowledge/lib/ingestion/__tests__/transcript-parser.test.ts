import { describe, it, expect } from "vitest";
import { parseVtt } from "../transcript-parser";

describe("parseVtt", () => {
  it("parses Teams-style VTT with voice tags", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.000
<v Jonas Merfeld>Guten Morgen zusammen.</v>

00:00:04.500 --> 00:00:09.000
<v Anna Becker>Hallo Jonas, wie war dein Wochenende?</v>
`;
    const cues = parseVtt(vtt);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({
      speaker: "Jonas Merfeld",
      startSec: 1,
      endSec: 4,
      text: "Guten Morgen zusammen.",
    });
    expect(cues[1].speaker).toBe("Anna Becker");
  });

  it("falls back to 'Speaker: Text' pattern when no voice tag", () => {
    const vtt = `WEBVTT

00:01:23.456 --> 00:01:30.789
Jonas: Lass uns über die Anforderungen sprechen.
`;
    const cues = parseVtt(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0].speaker).toBe("Jonas");
    expect(cues[0].text).toBe("Lass uns über die Anforderungen sprechen.");
    expect(cues[0].startSec).toBeCloseTo(83.456, 2);
  });

  it("handles cues without identifiable speaker", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
Diese Zeile hat keinen Sprecher.
`;
    const cues = parseVtt(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0].speaker).toBe("");
    expect(cues[0].text).toBe("Diese Zeile hat keinen Sprecher.");
  });

  it("returns empty array for non-VTT input", () => {
    expect(parseVtt("not a vtt")).toEqual([]);
  });
});
