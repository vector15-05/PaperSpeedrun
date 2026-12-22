import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadConfig, parseArxivId, Script, type Timings } from "@ps/shared";
import { createStorage, getJson, putJson, stageKey, type Storage } from "@ps/storage";
import { encodeWav, joinSegments, normalizeLoudness, type VoicedSegment } from "./audio.ts";
import { synthesize } from "./client.ts";

/** Silence between segments, on top of the short silences Kokoro leaves itself. */
const PAUSE_SECONDS = 0.3;
const MAX_SECONDS = 120;

export interface TtsResult {
  durationSeconds: number;
  wordsPerSecond: number;
  loudnessLufs: number;
  voice: string;
  speed: number;
}

const log = (message: string) => console.log(`[tts] ${message}`);

/**
 * The TTS stage. Reads script/script.json and writes, under papers/{arxivId}/tts/:
 *   segments/NN.wav (raw per-segment audio), narration.wav (joined, normalized,
 *   48 kHz stereo), timings.json (segment and word times), run.json.
 */
export async function runTts(input: string, storage: Storage = createStorage()): Promise<TtsResult> {
  const { id } = parseArxivId(input);
  const scriptKey = `${stageKey(id, "script")}script.json`;
  if (!(await storage.exists(scriptKey))) {
    throw new Error(`No script for ${id}; run the script stage first.`);
  }
  const script = Script.parse(await getJson(storage, scriptKey));
  const { TTS_VOICE: requestedVoice, TTS_SPEED: speed } = loadConfig();

  const started = performance.now();
  const voiced: VoicedSegment[] = [];
  let sampleRate = 0;
  let voice = "";
  for (const segment of script.segments) {
    const result = await synthesize(segment.text, requestedVoice, speed);
    if (sampleRate && result.sampleRate !== sampleRate) throw new Error("TTS sample rate changed between segments");
    sampleRate = result.sampleRate;
    voice = result.voice;
    voiced.push({ id: segment.id, pcm: result.pcm, words: result.words });
    log(`segment ${segment.id + 1}/${script.segments.length}: ${(result.pcm.length / sampleRate).toFixed(1)} s`);
  }
  const synthSeconds = (performance.now() - started) / 1000;

  const joined = joinSegments(voiced, sampleRate, PAUSE_SECONDS);
  if (joined.durationSeconds > MAX_SECONDS) {
    throw new Error(
      `Narration is ${joined.durationSeconds} s, over the ${MAX_SECONDS} s limit; regenerate a shorter script.`,
    );
  }
  if (joined.durationSeconds < 60 || joined.durationSeconds > 90) {
    log(`warning: narration is ${joined.durationSeconds} s, outside the 60-90 s target`);
  }

  const work = await mkdtemp(path.join(tmpdir(), "ps-tts-"));
  try {
    const raw = path.join(work, "narration-raw.wav");
    const normalized = path.join(work, "narration.wav");
    await Bun.write(raw, encodeWav(joined.pcm, sampleRate));
    const loudnessLufs = await normalizeLoudness(raw, normalized);

    const totalWords = joined.segments.reduce((sum, segment) => sum + segment.words.length, 0);
    const speechSeconds = voiced.reduce((sum, segment) => sum + segment.pcm.length / sampleRate, 0);
    const result: TtsResult = {
      durationSeconds: joined.durationSeconds,
      wordsPerSecond: Math.round((totalWords / speechSeconds) * 100) / 100,
      loudnessLufs,
      voice,
      speed,
    };
    const timings: Timings = { durationSeconds: joined.durationSeconds, segments: joined.segments };

    const dir = stageKey(id, "tts");
    await storage.removePrefix(dir);
    for (const segment of voiced) {
      await storage.put(`${dir}segments/${String(segment.id).padStart(2, "0")}.wav`, encodeWav(segment.pcm, sampleRate));
    }
    await storage.putFile(`${dir}narration.wav`, normalized);
    await putJson(storage, `${dir}timings.json`, timings);
    await putJson(storage, `${dir}run.json`, {
      ...result,
      pauseSeconds: PAUSE_SECONDS,
      synthSeconds: Math.round(synthSeconds * 10) / 10,
      createdAt: new Date().toISOString(),
    });
    return result;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
