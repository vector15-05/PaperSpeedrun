import type { Script, Timings } from "@ps/shared";
import { MIN_FIGURE_SECONDS } from "./layout.ts";

// When each figure card is on screen, and the text for the title card.

export interface FigureSpan {
  figure: string;
  start: number;
  end: number;
}

/**
 * R-3: one span per run of segments showing the same figure. A span lasts until
 * the next segment starts, so a figure used by two segments in a row stays up
 * instead of fading out and back in. Spans start after the title card
 * (`notBefore`), which uses the same part of the frame.
 */
export function figureSpans(
  script: Script,
  timings: Timings,
  available: Set<string>,
  notBefore: number,
): FigureSpan[] {
  const figureFor = new Map(script.segments.map((segment) => [segment.id, segment.figure]));
  const spans: FigureSpan[] = [];

  timings.segments.forEach((segment, i) => {
    const figure = figureFor.get(segment.id);
    if (!figure || !available.has(figure)) return;
    const end = timings.segments[i + 1]?.start ?? timings.durationSeconds;
    const last = spans[spans.length - 1];
    if (last && last.figure === figure && Math.abs(last.end - segment.start) < 1e-6) {
      last.end = end;
    } else {
      spans.push({ figure, start: segment.start, end });
    }
  });

  return spans
    .map((span) => ({ ...span, start: Math.max(span.start, notBefore) }))
    .filter((span) => span.end - span.start >= MIN_FIGURE_SECONDS);
}

/** Title card authors: the first three, then "et al." */
export function authorsLine(authors: string[]): string {
  return authors.length <= 3 ? authors.join(", ") : `${authors.slice(0, 3).join(", ")} et al.`;
}

/** arXiv titles can hold line breaks and TeX ($\alpha$, \emph{...}); show them as plain text. */
export function plainTitle(title: string): string {
  return title
    .replace(/\\(?:emph|textbf|textit|mathrm|mathbf|text)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/[${}\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
