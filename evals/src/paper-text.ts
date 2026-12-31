import { runCommand } from "@ps/shared";
import { createStorage, stageKey } from "@ps/storage";

// Checks that a quoted passage really is in the paper, so a proposed label can't
// rest on a made-up quote. Text comes from the paper's PDF in DATA_DIR (not in the
// repo: papers are their authors' work).

/**
 * Letters and digits only, lowercased. PDF text breaks words across lines with
 * hyphens, splits ligatures and mangles quotes and dashes; comparing only letters
 * and digits makes "state-\nspace", "state-space" and "state space" all match.
 */
export function squash(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export interface PaperText {
  /** The squashed text of the whole paper. */
  squashed: string;
  /** Where each page starts in `squashed` (page 1 at index 0). */
  pageStarts: number[];
}

export function paperTextFromPages(pages: string[]): PaperText {
  const pageStarts: number[] = [];
  let squashed = "";
  for (const page of pages) {
    pageStarts.push(squashed.length);
    squashed += squash(page);
  }
  return { squashed, pageStarts };
}

/** Quotes shorter than this (letters and digits) could match by chance. */
export const MIN_QUOTE_LENGTH = 20;

export type QuoteMatch =
  | { found: true; page: number }
  | { found: false; reason: "not in the paper" | "too short to check" };

/** Find a quote in the paper; returns the page it starts on (1-based). */
export function findQuote(paper: PaperText, quote: string): QuoteMatch {
  const needle = squash(quote);
  if (needle.length < MIN_QUOTE_LENGTH) return { found: false, reason: "too short to check" };
  const at = paper.squashed.indexOf(needle);
  if (at === -1) return { found: false, reason: "not in the paper" };
  let page = 1;
  paper.pageStarts.forEach((start, index) => {
    if (start <= at) page = index + 1;
  });
  return { found: true, page };
}

/** The paper's text from its PDF, or null when the PDF isn't in DATA_DIR (e.g. in CI). */
export async function loadPaperText(arxivId: string): Promise<PaperText | null> {
  const storage = createStorage();
  const key = stageKey(arxivId, "fetch", "paper.pdf");
  if (!(await storage.exists(key))) return null;
  const pdf = await storage.toLocalFile(key);
  const { stdout } = await runCommand(["pdftotext", "-enc", "UTF-8", pdf, "-"]);
  // pdftotext ends every page with a form feed.
  return paperTextFromPages(stdout.split("\f"));
}
