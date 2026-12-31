import { describe, expect, test } from "bun:test";
import { labelFileProblems, type Claim, type FrozenScript, type LabelFile } from "./labels.ts";
import { addTallies, errorRate, formatRate, tally } from "./metrics.ts";
import { findQuote, paperTextFromPages, squash } from "./paper-text.ts";

describe("squash", () => {
  test("ignores case, punctuation, line-break hyphens and ligatures", () => {
    expect(squash("State-\nspace models")).toBe(squash("state space Models"));
    expect(squash("ﬁnetuning")).toBe("finetuning");
    expect(squash("5× higher “throughput”")).toBe("5higherthroughput");
  });
});

describe("findQuote", () => {
  const paper = paperTextFromPages([
    "Page one talks about Transformers and their quadratic cost.",
    "On page two, Mamba achieves 5× higher through-\nput than Transformers of similar size.",
  ]);

  test("finds a quote across a hyphenated line break and reports its page", () => {
    expect(findQuote(paper, "Mamba achieves 5× higher throughput than Transformers of similar size")).toEqual({
      found: true,
      page: 2,
    });
  });

  test("finds a quote on the first page", () => {
    expect(findQuote(paper, "talks about Transformers and their quadratic cost")).toEqual({ found: true, page: 1 });
  });

  test("rejects a quote that isn't there", () => {
    expect(findQuote(paper, "Mamba achieves 5× higher throughput than Transformers twice its size")).toEqual({
      found: false,
      reason: "not in the paper",
    });
  });

  test("refuses quotes too short to be meaningful", () => {
    expect(findQuote(paper, "Mamba")).toEqual({ found: false, reason: "too short to check" });
  });
});

const frozen: FrozenScript = {
  arxivId: "2312.00752",
  frozenAt: "2026-12-31T00:00:00.000Z",
  model: "gemini-3.6-flash",
  writtenAt: "2026-12-24T15:25:51.214Z",
  script: {
    arxivId: "2312.00752",
    title: "Mamba",
    targetSeconds: 75,
    segments: [0, 1, 2, 3, 4, 5].map((id) => ({
      id,
      text: id === 5 ? "Mamba matches Transformers twice its size while being 5 times faster." : `Segment ${id}.`,
      figure: null,
    })),
  },
};

function claim(overrides: Partial<Claim> = {}): Claim {
  return {
    id: "5.1",
    segment: 5,
    span: "matches Transformers twice its size",
    claim: "Mamba matches the quality of Transformers twice its size.",
    proposal: { by: "test", label: "supported", quote: "a passage from the paper", where: "Section 4", reasoning: "Says so." },
    decision: null,
    ...overrides,
  };
}

describe("labelFileProblems", () => {
  test("accepts a well-formed file", () => {
    expect(labelFileProblems({ arxivId: "2312.00752", claims: [claim()] }, frozen)).toEqual([]);
  });

  test("catches spans not in the narration, bad segments, duplicate ids and missing quotes", () => {
    const labels: LabelFile = {
      arxivId: "2312.00752",
      claims: [
        claim({ span: "matches Transformers three times its size" }),
        claim({ id: "5.1", span: "5 times faster", proposal: { ...claim().proposal, label: "distorted", quote: null } }),
        claim({ id: "9.1", segment: 9 }),
        claim({ id: "4.1" }),
      ],
    };
    const problems = labelFileProblems(labels, frozen).join("\n");
    expect(problems).toContain("isn't in segment 5's text");
    expect(problems).toContain("duplicate id");
    expect(problems).toContain("needs a quote");
    expect(problems).toContain("no segment 9");
    expect(problems).toContain("should start with its segment number 5");
  });
});

describe("metrics", () => {
  const decided = (label: "supported" | "unsupported" | "distorted") =>
    ({ label, by: "human", at: "2026-12-31T00:00:00.000Z" }) as const;
  const labels: LabelFile = {
    arxivId: "2312.00752",
    claims: [
      claim({ id: "5.1", decision: decided("supported") }),
      claim({ id: "5.2", decision: decided("distorted") }),
      claim({ id: "5.3", proposal: { ...claim().proposal, label: "unsupported", quote: null }, decision: decided("unsupported") }),
      claim({ id: "5.4" }),
    ],
  };

  test("counts only decided claims and tracks kept proposals", () => {
    expect(tally(labels)).toEqual({
      claims: 4,
      decided: 3,
      supported: 1,
      unsupported: 1,
      distorted: 1,
      reviewed: 3,
      proposalKept: 2,
    });
  });

  test("a decision by the proposer itself isn't counted as a review", () => {
    const self = { label: "supported", by: "test", at: "2026-12-31T00:00:00.000Z" } as const;
    const t = tally({ arxivId: "2312.00752", claims: [claim({ decision: self })] });
    expect(t).toMatchObject({ decided: 1, supported: 1, reviewed: 0, proposalKept: 0 });
  });

  test("error rate is unsupported plus distorted over decided", () => {
    expect(errorRate(tally(labels))).toBeCloseTo(2 / 3);
    expect(errorRate(tally({ arxivId: "x", claims: [claim()] }))).toBeNull();
  });

  test("tallies add up and rates show their counts", () => {
    const t = addTallies(tally(labels), tally(labels));
    expect(t.decided).toBe(6);
    expect(formatRate(t.unsupported + t.distorted, t.decided)).toBe("67% (4 of 6)");
    expect(formatRate(0, 0)).toBe("n/a");
  });
});
