import { expect, test } from "bun:test";
import type { SegmentTiming, TimedWord } from "@ps/shared";
import { assColor, assTime, buildAss, captionChunks, chunkWords, displayWord } from "./captions.ts";

/** Words spoken back to back, 0.3 s each, starting at `start`. */
function words(text: string, start = 0): TimedWord[] {
  const at = (i: number) => Math.round((start + i * 0.3) * 1000) / 1000;
  return text.split(" ").map((word, i) => ({ text: word, start: at(i), end: at(i + 1) }));
}

const texts = (chunks: { text: string }[][]) => chunks.map((chunk) => chunk.map((word) => word.text).join(" "));

test("displayWord drops brackets, quotes and trailing clause punctuation", () => {
  expect(displayWord("networks,")).toBe("networks");
  expect(displayWord("(RNNs).")).toBe("RNNs");
  expect(displayWord('"attention"')).toBe("attention");
  expect(displayWord("self-attention")).toBe("self-attention");
  expect(displayWord("28.4")).toBe("28.4");
  expect(displayWord("it's")).toBe("it's");
  expect(displayWord("once?")).toBe("once?");
  expect(displayWord("90%")).toBe("90%");
  expect(displayWord("—")).toBe("");
});

test("chunks hold at most 4 words and break after punctuation", () => {
  expect(texts(chunkWords(words("What if computer models could understand an entire sentence")))).toEqual([
    "What if computer",
    "models could",
    "understand an",
    "entire sentence",
  ]);
  expect(texts(chunkWords(words("For years, translation relied on recurrent networks.")))).toEqual([
    "For years",
    "translation relied on",
    "recurrent networks",
  ]);
});

test("chunks stay short enough to fit on screen", () => {
  for (const chunk of texts(chunkWords(words("multi-head attention runs several comparisons in representation spaces")))) {
    expect(chunk.length).toBeLessThanOrEqual(26);
  }
});

test("a lone word joins or borrows from its clause, never across punctuation", () => {
  expect(texts(chunkWords(words("It beat the old record. Easily.")))).toEqual(["It beat the", "old record", "Easily"]);
  expect(texts(chunkWords(words("Training became much faster")))).toEqual(["Training became", "much faster"]);
  expect(texts(chunkWords(words("It is fast, really")))).toEqual(["It is fast", "really"]);
  expect(texts(chunkWords(words("Models got better")))).toEqual(["Models got better"]);
});

test("each chunk stays up until the next starts; the last is held but not into the next segment", () => {
  const segments: SegmentTiming[] = [
    { id: 0, start: 0, end: 1.5, words: words("one two three four five") },
    { id: 1, start: 1.6, end: 2.2, words: words("six seven", 1.6) },
  ];
  const chunks = captionChunks(segments);
  expect(texts(chunks.map((chunk) => chunk.words))).toEqual(["one two three", "four five", "six seven"]);
  expect(chunks.map(({ start, end }) => [start, end])).toEqual([
    [0, 0.9],
    [0.9, 1.6],
    [1.6, 2.45],
  ]);
});

test("assTime and assColor use the ASS formats", () => {
  expect(assTime(0)).toBe("0:00:00.00");
  expect(assTime(83.456)).toBe("0:01:23.46");
  expect(assTime(3725.1)).toBe("1:02:05.10");
  expect(assColor("#FFE500")).toBe("&H0000E5FF&");
});

test("buildAss highlights one word per event and escapes override braces", () => {
  const ass = buildAss([{ id: 0, start: 0, end: 0.9, words: words("Attention {is} needed") }], "Montserrat ExtraBold");
  expect(ass).toContain("PlayResX: 1080");
  expect(ass).toContain("Style: Caption,Montserrat ExtraBold,");
  const events = ass.split("\n").filter((line) => line.startsWith("Dialogue:"));
  expect(events).toHaveLength(3);
  expect(events[0]).toContain("0:00:00.00,0:00:00.30");
  expect(events[1]).toContain("Attention {\\c&H0000E5FF&}is{\\r} needed");
  expect(events[2]).toContain("0:00:00.60,0:00:01.15");
});
