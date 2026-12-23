import { expect, test } from "bun:test";
import type { Script, Timings } from "@ps/shared";
import { authorsLine, figureSpans, plainTitle } from "./timeline.ts";

const figures: (string | null)[] = [null, "fig1", "fig1", "fig2", null, "fig9", "fig3"];
const script: Script = {
  arxivId: "2401.00001",
  title: "Test",
  targetSeconds: 75,
  segments: figures.map((figure, id) => ({ id, text: "Words.", figure })),
};
// Segment i runs from 10i to 10i + 9.7, then a 0.3 s pause.
const timings: Timings = {
  durationSeconds: 69.7,
  segments: figures.map((_, id) => ({ id, start: id * 10, end: id * 10 + 9.7, words: [] })),
};

test("figure spans merge repeated figures, skip missing ones and run until the next segment", () => {
  expect(figureSpans(script, timings, new Set(["fig1", "fig2", "fig3"]), 2.5)).toEqual([
    { figure: "fig1", start: 10, end: 30 },
    { figure: "fig2", start: 30, end: 40 },
    { figure: "fig3", start: 60, end: 69.7 },
  ]);
});

test("figure spans start after the title card, and very short ones are dropped", () => {
  const early = { ...script, segments: script.segments.map((s) => ({ ...s, figure: s.id === 0 ? "fig1" : null })) };
  expect(figureSpans(early, timings, new Set(["fig1"]), 2.5)).toEqual([{ figure: "fig1", start: 2.5, end: 10 }]);
  expect(figureSpans(early, timings, new Set(["fig1"]), 9.5)).toEqual([]);
});

test("authorsLine lists three authors, then et al.", () => {
  expect(authorsLine(["A"])).toBe("A");
  expect(authorsLine(["A", "B", "C"])).toBe("A, B, C");
  expect(authorsLine(["A", "B", "C", "D"])).toBe("A, B, C et al.");
});

test("plainTitle removes TeX and line breaks", () => {
  expect(plainTitle("Attention Is All\n  You Need")).toBe("Attention Is All You Need");
  expect(plainTitle("$\\alpha$-Divergence for \\emph{Fast} Models")).toBe("alpha-Divergence for Fast Models");
  expect(plainTitle("Scaling to $10^{6}$ tokens")).toBe("Scaling to 10^6 tokens");
});
