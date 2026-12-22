import { describe, expect, test } from "bun:test";
import { formatArxivId, InvalidArxivIdError, parseArxivId } from "./arxiv.ts";

describe("parseArxivId", () => {
  test.each([
    ["2401.12345", "2401.12345", null],
    ["2401.12345v2", "2401.12345", 2],
    ["0704.0001", "0704.0001", null],
    ["arXiv:2401.12345", "2401.12345", null],
    ["  2401.12345  ", "2401.12345", null],
    ["https://arxiv.org/abs/2401.12345", "2401.12345", null],
    ["https://arxiv.org/abs/2401.12345v3", "2401.12345", 3],
    ["https://arxiv.org/pdf/2401.12345", "2401.12345", null],
    ["https://arxiv.org/pdf/2401.12345v1.pdf", "2401.12345", 1],
    ["http://export.arxiv.org/abs/2401.12345/", "2401.12345", null],
    ["https://www.arxiv.org/abs/2401.12345?context=cs", "2401.12345", null],
    ["hep-th/9901001", "hep-th/9901001", null],
    ["math.GT/0309136v2", "math.GT/0309136", 2],
    ["https://arxiv.org/abs/cond-mat/0102536v1", "cond-mat/0102536", 1],
  ])("%s", (input, id, version) => {
    expect(parseArxivId(input)).toEqual({ id, version });
  });

  test.each([
    "",
    "hello",
    "2401.123",
    "24011.12345",
    "https://example.com/abs/2401.12345",
    "https://arxiv.org/list/cs.LG/recent",
    "https://notarxiv.org/abs/2401.12345",
  ])("rejects %p", (input) => {
    expect(() => parseArxivId(input)).toThrow(InvalidArxivIdError);
  });
});

test("formatArxivId", () => {
  expect(formatArxivId({ id: "2401.12345", version: 2 })).toBe("2401.12345v2");
  expect(formatArxivId({ id: "hep-th/9901001", version: null })).toBe("hep-th/9901001");
});
