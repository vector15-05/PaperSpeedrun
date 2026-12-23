import { describe, expect, test } from "bun:test";
import { checkDraft, estimateSeconds, WORDS_PER_SECOND_AT_1X, wordRange } from "./validate.ts";

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");

/** A draft of `segments` segments totalling about `totalWords` words. */
function draft(segments = 8, totalWords = 136, figures: (string | null)[] = []) {
  return {
    title: "Attention is all it takes",
    segments: Array.from({ length: segments }, (_, i) => ({
      text: words(Math.round(totalWords / segments)),
      figure: figures[i] ?? null,
    })),
  };
}

const check = (value: unknown, figureIds = ["fig1", "fig3"]) =>
  checkDraft(JSON.stringify(value), "1706.03762", figureIds);

describe("checkDraft", () => {
  test("accepts a good draft and fills in ids, arxivId and targetSeconds", () => {
    const result = check(draft(8, 136, ["fig1", null, "fig3"]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.script.arxivId).toBe("1706.03762");
    expect(result.script.targetSeconds).toBe(75);
    expect(result.script.segments.map((s) => s.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(result.script.segments[0]?.figure).toBe("fig1");
  });

  test("rejects invalid JSON", () => {
    expect(checkDraft("{not json", "x", [])).toEqual({ ok: false, problems: ["The response was not valid JSON."] });
  });

  test("rejects too few segments", () => {
    const result = check(draft(4, 136));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.join()).toContain("segments");
  });

  test("rejects figures that were not extracted", () => {
    const result = check(draft(8, 136, ["fig2"]));
    expect(result).toEqual({
      ok: false,
      problems: [`Segment 0 uses figure "fig2", which does not exist. Use one of: fig1, fig3, or null.`],
    });
  });

  test("rejects LaTeX, citations and URLs", () => {
    const bad = draft(8, 136);
    bad.segments[1]!.text += " with $O(n^2)$ cost";
    bad.segments[2]!.text += " as shown before [12, 14].";
    bad.segments[3]!.text += " see https://example.com";
    const result = check(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems).toEqual([
        "Segment 1 contains LaTeX or math symbols (\\ $ ^ _ { }).",
        "Segment 2 contains a numeric citation like [12].",
        "Segment 3 contains a URL.",
      ]);
    }
  });

  test("rejects scripts too short or long enough to push the reel past 90 s", () => {
    // At 2.0 words/s the check accepts 110-156 words.
    expect(check(draft(8, 104)).ok).toBe(false);
    expect(check(draft(8, 112)).ok).toBe(true);
    expect(check(draft(8, 152)).ok).toBe(true);
    expect(check(draft(8, 160)).ok).toBe(false);
  });

  test("rejects a long title", () => {
    const long = { ...draft(), title: "x".repeat(71) };
    expect(check(long).ok).toBe(false);
  });
});

test("estimateSeconds uses the speaking rate", () => {
  const script = { segments: [{ id: 0, text: words(150), figure: null }] };
  expect(estimateSeconds(script, WORDS_PER_SECOND_AT_1X)).toBe(150 / WORDS_PER_SECOND_AT_1X);
});

test("wordRange scales with speaking speed", () => {
  expect(wordRange(2.0)).toEqual({ min: 120, max: 150 });
  expect(wordRange(2.0 * 1.2)).toEqual({ min: 150, max: 180 });
});

test("a faster voice accepts a longer script", () => {
  const long = JSON.stringify(draft(8, 176));
  expect(checkDraft(long, "x", [], 2.0).ok).toBe(false);
  expect(checkDraft(long, "x", [], 2.0 * 1.2).ok).toBe(true);
});

test("rejects narration that points at the figure", () => {
  const pointing = draft(8, 136, ["fig1", "fig3"]);
  pointing.segments[0]!.text += " This diagram shows the model.";
  pointing.segments[1]!.text += " It is seen here on the right.";
  const result = check(pointing);
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.problems).toEqual([
      `Segment 0 points at the figure ("This diagram"); describe the idea itself instead.`,
      `Segment 1 points at the figure ("seen here"); describe the idea itself instead.`,
      `Segment 1 points at the figure ("on the right"); describe the idea itself instead.`,
    ]);
  }
});
