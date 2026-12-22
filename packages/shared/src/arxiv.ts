// F-1: accept an arXiv ID, abstract-page URL or PDF URL and normalize it.
//
// Two ID formats exist:
//   new (2007+):  2401.12345, 0704.0001        -> YYMM.NNNN or YYMM.NNNNN
//   old (<2007):  hep-th/9901001, math.GT/0309136
// Either can carry a version suffix such as v2.

export interface ArxivRef {
  /** The ID without a version, e.g. "2401.12345" or "hep-th/9901001". */
  id: string;
  /** The version if the input named one; null means "latest", resolved at fetch time. */
  version: number | null;
}

export class InvalidArxivIdError extends Error {
  constructor(input: string) {
    super(`Not a recognizable arXiv ID or URL: "${input}"`);
    this.name = "InvalidArxivIdError";
  }
}

const NEW_ID = /^(\d{4}\.\d{4,5})(?:v(\d+))?$/;
const OLD_ID = /^([a-z]+(?:-[a-z]+)*(?:\.[A-Z]{2})?\/\d{7})(?:v(\d+))?$/;

export function parseArxivId(input: string): ArxivRef {
  let candidate = input.trim().replace(/^arxiv:/i, "");

  if (/^https?:\/\//i.test(candidate)) {
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      throw new InvalidArxivIdError(input);
    }
    const host = url.hostname.toLowerCase();
    if (host !== "arxiv.org" && !host.endsWith(".arxiv.org")) {
      throw new InvalidArxivIdError(input);
    }
    const match = url.pathname.match(/^\/(?:abs|pdf)\/(.+?)(?:\.pdf)?\/?$/);
    if (!match?.[1]) throw new InvalidArxivIdError(input);
    candidate = match[1];
  }

  const match = candidate.match(NEW_ID) ?? candidate.match(OLD_ID);
  if (!match?.[1]) throw new InvalidArxivIdError(input);

  return {
    id: match[1],
    version: match[2] ? Number(match[2]) : null,
  };
}

/** "2401.12345" + 2 -> "2401.12345v2" */
export function formatArxivId(ref: ArxivRef): string {
  return ref.version === null ? ref.id : `${ref.id}v${ref.version}`;
}
