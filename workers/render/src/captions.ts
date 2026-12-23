import type { SegmentTiming, TimedWord } from "@ps/shared";
import { CAPTION_CENTER, CAPTION_FONT_SIZE, CAPTION_MARGIN, COLORS, HEIGHT, WIDTH } from "./layout.ts";

// R-2: captions burned in from tts/timings.json as an ASS subtitle file (libass).
// 2-4 words on screen at a time; the word being spoken is highlighted.

const MAX_WORDS = 4;
/** Longer chunks wrap to a third line at this font size. */
const MAX_CHARS = 22;
/** How long the last chunk of a segment stays up after its last word. */
const HOLD_SECONDS = 0.25;

export interface CaptionWord {
  text: string;
  start: number;
  end: number;
}

export interface CaptionChunk {
  words: CaptionWord[];
  start: number;
  end: number;
}

/**
 * What a spoken word looks like on screen: no brackets, double quotes, trailing
 * commas or full stops. Keeps ? ! % and inner punctuation (self-attention, it's, 28.4).
 */
export function displayWord(text: string): string {
  return text
    .replace(/[()[\]"“”]/g, "")
    .replace(/^[^\p{L}\p{N}$£€]+/u, "")
    .replace(/[^\p{L}\p{N}?!%]+$/u, "");
}

const endsClause = (text: string) => /[.,;:?!]["'”’)]*$/.test(text);

const chars = (words: CaptionWord[]) => words.map((word) => word.text).join(" ").length;

/** Split one segment's words into chunks, breaking after clause punctuation. */
export function chunkWords(words: TimedWord[]): CaptionWord[][] {
  // `clauseEnd`: the chunk ends at punctuation, so nothing may join it from the next chunk.
  const chunks: { words: CaptionWord[]; clauseEnd: boolean }[] = [];
  let current: CaptionWord[] = [];
  const flush = (clauseEnd: boolean) => {
    if (current.length) chunks.push({ words: current, clauseEnd });
    current = [];
  };

  for (const word of words) {
    const text = displayWord(word.text);
    if (!text) continue;
    const next = { text, start: word.start, end: word.end };
    if (current.length >= MAX_WORDS || (current.length && chars([...current, next]) > MAX_CHARS)) flush(false);
    current.push(next);
    if (endsClause(word.text)) flush(true);
  }
  flush(true);

  // A lone word after a chunk of the same clause reads badly: join that chunk if
  // it has room, otherwise take its last word.
  for (let i = chunks.length - 1; i > 0; i--) {
    const chunk = chunks[i]!;
    const before = chunks[i - 1]!;
    if (chunk.words.length !== 1 || before.clauseEnd) continue;
    const joined = [...before.words, ...chunk.words];
    if (joined.length <= MAX_WORDS && chars(joined) <= MAX_CHARS + 4) {
      chunks.splice(i - 1, 2, { words: joined, clauseEnd: chunk.clauseEnd });
    } else if (before.words.length >= 3) {
      chunk.words.unshift(before.words.pop()!);
    }
  }
  return chunks.map((chunk) => chunk.words);
}

/**
 * Chunks with display times for every segment. A chunk stays up until the next
 * one starts, so captions don't flicker between words; the last chunk of a
 * segment is held briefly, but never into the next segment.
 */
export function captionChunks(segments: SegmentTiming[]): CaptionChunk[] {
  const result: CaptionChunk[] = [];
  segments.forEach((segment, s) => {
    const nextSegmentStart = segments[s + 1]?.start ?? Infinity;
    const chunks = chunkWords(segment.words);
    chunks.forEach((words, c) => {
      const next = chunks[c + 1];
      const last = words[words.length - 1]!;
      const end = next ? next[0]!.start : Math.min(last.end + HOLD_SECONDS, nextSegmentStart);
      result.push({ words, start: words[0]!.start, end });
    });
  });
  return result;
}

/** ASS time: h:mm:ss.cc */
export function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(cs / 360_000);
  const m = Math.floor((cs % 360_000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${h}:${pad(m)}:${pad(s)}.${pad(cs % 100)}`;
}

/** "#RRGGBB" as an ASS colour: &HAABBGGRR, alpha 00 = opaque. */
export function assColor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => hex.slice(i, i + 2).toUpperCase());
  return `&H00${b}${g}${r}&`;
}

/** Braces start override tags and backslashes start escapes in ASS text. */
const assText = (text: string) => text.replace(/[{}]/g, "").replace(/\\/g, "/");

/** The whole subtitle file. */
export function buildAss(segments: SegmentTiming[], fontName: string): string {
  const style = [
    "Caption",
    fontName,
    CAPTION_FONT_SIZE,
    assColor(COLORS.text),
    assColor(COLORS.text),
    "&H00000000&", // outline
    "&H80000000&", // shadow, half transparent
    0, // bold: the font is already ExtraBold
    0,
    0,
    0,
    100,
    100,
    0,
    0,
    1, // border style: outline + shadow
    7, // outline width
    3, // shadow distance
    5, // alignment: middle centre
    CAPTION_MARGIN,
    CAPTION_MARGIN,
    0,
    1,
  ].join(",");

  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${WIDTH}`,
    `PlayResY: ${HEIGHT}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: ${style}`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const position = `{\\pos(${CAPTION_CENTER.x},${CAPTION_CENTER.y})}`;
  const highlight = `{\\c${assColor(COLORS.highlight)}}`;

  // One event per word: the chunk's text with that word in the highlight colour.
  for (const chunk of captionChunks(segments)) {
    chunk.words.forEach((word, i) => {
      const start = i === 0 ? chunk.start : word.start;
      const end = i === chunk.words.length - 1 ? chunk.end : chunk.words[i + 1]!.start;
      if (assTime(end) <= assTime(start)) return;
      const text = chunk.words
        .map((other, j) => (j === i ? `${highlight}${assText(other.text)}{\\r}` : assText(other.text)))
        .join(" ");
      lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Caption,,0,0,0,,${position}${text}`);
    });
  }
  return lines.join("\n") + "\n";
}
