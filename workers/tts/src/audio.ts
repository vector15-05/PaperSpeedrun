import { runCommand, type SegmentTiming, type TimedWord } from "@ps/shared";

// T-3: join segment audio with short pauses, then normalize loudness.

/** Mono 16-bit PCM as a WAV file. */
export function encodeWav(pcm: Int16Array, sampleRate: number): Uint8Array {
  const dataBytes = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) =>
    [...text].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));

  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);
  new Int16Array(buffer, 44).set(pcm);
  return new Uint8Array(buffer);
}

export interface VoicedSegment {
  id: number;
  pcm: Int16Array;
  words: TimedWord[];
}

const round = (seconds: number) => Math.round(seconds * 1000) / 1000;

/**
 * Concatenate segments with `pauseSeconds` of silence between them, and move
 * every word time onto the joined timeline. Sample-exact, so timings stay true.
 */
export function joinSegments(segments: VoicedSegment[], sampleRate: number, pauseSeconds: number) {
  const pause = Math.round(pauseSeconds * sampleRate);
  const total =
    segments.reduce((sum, segment) => sum + segment.pcm.length, 0) + pause * Math.max(0, segments.length - 1);
  const pcm = new Int16Array(total);
  const timings: SegmentTiming[] = [];

  let position = 0;
  segments.forEach((segment, index) => {
    if (index > 0) position += pause;
    const start = position / sampleRate;
    pcm.set(segment.pcm, position);
    position += segment.pcm.length;
    const end = position / sampleRate;
    timings.push({
      id: segment.id,
      start: round(start),
      end: round(end),
      words: segment.words.map((word) => ({
        text: word.text,
        start: round(Math.min(start + word.start, end)),
        end: round(Math.min(start + word.end, end)),
      })),
    });
  });

  return { pcm, segments: timings, durationSeconds: round(total / sampleRate) };
}

// Claude.md section 5: about -14 LUFS. True peak and loudness range are loudnorm's usual values.
const LOUDNORM = "I=-14:TP=-1.5:LRA=11";

interface Measured {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

async function measureLoudness(file: string): Promise<Measured> {
  const { stderr } = await runCommand([
    "ffmpeg", "-hide_banner", "-nostats", "-i", file,
    "-af", `loudnorm=${LOUDNORM}:print_format=json`, "-f", "null", "-",
  ]);
  const json = stderr.match(/\{[^{}]*"input_i"[^{}]*\}/)?.[0];
  if (!json) throw new Error("ffmpeg loudnorm printed no measurements");
  return JSON.parse(json) as Measured;
}

/**
 * Two-pass loudness normalization: measure, then apply one linear gain so the
 * voice sounds the same, just at the target loudness. Output is the reel's audio
 * format: 48 kHz stereo. Returns the output's integrated loudness in LUFS.
 */
export async function normalizeLoudness(input: string, output: string): Promise<number> {
  const m = await measureLoudness(input);
  await runCommand([
    "ffmpeg", "-hide_banner", "-nostats", "-y", "-i", input,
    "-af",
    `loudnorm=${LOUDNORM}:measured_I=${m.input_i}:measured_TP=${m.input_tp}` +
      `:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
    "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", output,
  ]);
  return Number((await measureLoudness(output)).input_i);
}
