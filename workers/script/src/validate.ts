import { Script, type Script as ScriptType } from "@ps/shared";

// S-3/S-4/S-5: checks on Gemini's output before it is accepted.

/**
 * Speaking rate for planning, at speed 1.0; scaled by TTS_SPEED. Kokoro's
 * af_heart measured 1.9-2.2 words/s depending on the text (numbers and technical
 * terms are slower), so this sits at the slow end: a slow text must still fit.
 */
export const WORDS_PER_SECOND_AT_1X = 2.0;
export const TARGET_SECONDS = 75;
/**
 * Seconds of speech the prompt asks for. The reel adds about 0.3 s of pause per
 * segment and a 2.5 s end card, so this gives reels of roughly 63-84 s.
 */
const SPEECH_SECONDS = { min: 62, max: 75 };
/**
 * What the check accepts, a little wider than the prompt asks for. The maximum
 * keeps the reel under 90 s even when the voice reads slower than planned.
 */
const MIN_SECONDS = 55;
const MAX_SECONDS = 78;
const MAX_TITLE_CHARS = 70;

/** What Gemini returns: the script without the fields the code fills in. */
export interface DraftScript {
  title: string;
  segments: { text: string; figure: string | null }[];
}

export type Checked = { ok: true; script: ScriptType } | { ok: false; problems: string[] };

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function estimateSeconds(script: Pick<ScriptType, "segments">, wordsPerSecond: number): number {
  const words = script.segments.reduce((sum, segment) => sum + wordCount(segment.text), 0);
  return words / wordsPerSecond;
}

/** How many words to ask for at this speaking rate, rounded to tens. */
export function wordRange(wordsPerSecond: number): { min: number; max: number } {
  const roundTen = (n: number) => Math.round(n / 10) * 10;
  return {
    min: roundTen(SPEECH_SECONDS.min * wordsPerSecond),
    max: roundTen(SPEECH_SECONDS.max * wordsPerSecond),
  };
}

// LaTeX or citation leftovers that a TTS voice would read out literally.
const NOT_SPEAKABLE: [RegExp, string][] = [
  [/[\\$^_{}]/, "LaTeX or math symbols (\\ $ ^ _ { })"],
  [/\[\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]/, "a numeric citation like [12]"],
  [/https?:\/\/|www\./, "a URL"],
];

// The figure appears on screen by itself; narration that points at it ("seen here
// on the right", "this visualization") only adds filler.
const POINTS_AT_FIGURE: RegExp[] = [
  /\b(?:this|these)\s+(?:diagram|figure|plot|chart|graph|visuali[sz]ation|image|panel|illustration|picture)s?\b/i,
  /\b(?:seen|shown|pictured|depicted|illustrated|visible)\s+(?:here|above|below)\b/i,
  /\b(?:you\s+can\s+see|look\s+at)\b/i,
  /\bon\s+the\s+(?:left|right)\b/i,
];

/** Turn Gemini's raw JSON text into a validated Script, or a list of problems to send back. */
export function checkDraft(
  raw: string,
  arxivId: string,
  figureIds: string[],
  wordsPerSecond = WORDS_PER_SECOND_AT_1X,
): Checked {
  let draft: DraftScript;
  try {
    draft = JSON.parse(raw) as DraftScript;
  } catch {
    return { ok: false, problems: ["The response was not valid JSON."] };
  }

  const parsed = Script.safeParse({
    arxivId,
    title: draft?.title,
    segments: Array.isArray(draft?.segments)
      ? draft.segments.map((segment, id) => ({ id, text: segment?.text, figure: segment?.figure ?? null }))
      : draft?.segments,
    targetSeconds: TARGET_SECONDS,
  });
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map((issue) => `${issue.path.join(".") || "script"}: ${issue.message}`),
    };
  }

  const script = parsed.data;
  const problems: string[] = [];
  const known = new Set(figureIds);

  if (script.title.length > MAX_TITLE_CHARS) {
    problems.push(`The title is ${script.title.length} characters; keep it under ${MAX_TITLE_CHARS}.`);
  }
  for (const segment of script.segments) {
    if (segment.figure !== null && !known.has(segment.figure)) {
      problems.push(
        `Segment ${segment.id} uses figure "${segment.figure}", which does not exist. ` +
          (figureIds.length ? `Use one of: ${figureIds.join(", ")}, or null.` : "Use null."),
      );
    }
    for (const [pattern, what] of NOT_SPEAKABLE) {
      if (pattern.test(segment.text)) problems.push(`Segment ${segment.id} contains ${what}.`);
    }
    for (const pattern of POINTS_AT_FIGURE) {
      const match = segment.text.match(pattern);
      if (match) {
        problems.push(`Segment ${segment.id} points at the figure ("${match[0]}"); describe the idea itself instead.`);
      }
    }
  }

  const seconds = estimateSeconds(script, wordsPerSecond);
  if (seconds < MIN_SECONDS || seconds > MAX_SECONDS) {
    const words = Math.round(seconds * wordsPerSecond);
    const range = wordRange(wordsPerSecond);
    problems.push(
      `The script is ${words} words (about ${Math.round(seconds)} s); it must be ${range.min} to ${range.max} words.`,
    );
  }

  return problems.length ? { ok: false, problems } : { ok: true, script };
}
