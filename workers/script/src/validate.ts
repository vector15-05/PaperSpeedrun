import { Script, type Script as ScriptType } from "@ps/shared";

// S-3/S-4/S-5: checks on Gemini's output before it is accepted.

/** Speaking rate used to estimate length before TTS (about 150 words a minute). */
export const WORDS_PER_SECOND = 2.5;
export const TARGET_SECONDS = 75;
/** Wider than the 60-90 s target: the estimate is rough, and reels must stay under 120 s. */
const MIN_SECONDS = 50;
const MAX_SECONDS = 100;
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

export function estimateSeconds(script: Pick<ScriptType, "segments">): number {
  const words = script.segments.reduce((sum, segment) => sum + wordCount(segment.text), 0);
  return words / WORDS_PER_SECOND;
}

// LaTeX or citation leftovers that a TTS voice would read out literally.
const NOT_SPEAKABLE: [RegExp, string][] = [
  [/[\\$^_{}]/, "LaTeX or math symbols (\\ $ ^ _ { })"],
  [/\[\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]/, "a numeric citation like [12]"],
  [/https?:\/\/|www\./, "a URL"],
];

/** Turn Gemini's raw JSON text into a validated Script, or a list of problems to send back. */
export function checkDraft(raw: string, arxivId: string, figureIds: string[]): Checked {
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
  }

  const seconds = estimateSeconds(script);
  if (seconds < MIN_SECONDS || seconds > MAX_SECONDS) {
    const words = Math.round(seconds * WORDS_PER_SECOND);
    problems.push(`The script is ${words} words (about ${Math.round(seconds)} s); it must be 150 to 220 words.`);
  }

  return problems.length ? { ok: false, problems } : { ok: true, script };
}
