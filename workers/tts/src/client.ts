import { loadConfig, TimedWord } from "@ps/shared";
import { z } from "zod";

// Client for services/tts-service.

const Response = z.object({
  sampleRate: z.number().int().positive(),
  duration: z.number().nonnegative(),
  voice: z.string(),
  pcm16: z.string(),
  words: z.array(TimedWord),
});

export interface Voiced {
  sampleRate: number;
  voice: string;
  /** Mono 16-bit samples. */
  pcm: Int16Array;
  /** Word times within this piece of audio, in seconds. */
  words: TimedWord[];
}

const REQUEST_TIMEOUT_MS = 120_000;
/** The service answers 503 while Kokoro loads (about a minute after it starts). */
const NOT_READY_RETRIES = 40;
const NOT_READY_WAIT_MS = 3_000;

export async function synthesize(text: string, voice: string | undefined, speed: number): Promise<Voiced> {
  const url = `${loadConfig().TTS_URL}/synthesize`;

  for (let attempt = 1; ; attempt++) {
    let response: globalThis.Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, voice, speed }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Can't reach the TTS service at ${url} (${reason}). Start it with: bun run tts-service`);
    }

    if (response.status === 503 && attempt < NOT_READY_RETRIES) {
      await Bun.sleep(NOT_READY_WAIT_MS);
      continue;
    }
    if (!response.ok) {
      throw new Error(`TTS service returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }

    const body = Response.parse(await response.json());
    // Copy into a fresh buffer so the Int16Array is aligned. Samples are little-endian.
    const bytes = new Uint8Array(Buffer.from(body.pcm16, "base64"));
    return {
      sampleRate: body.sampleRate,
      voice: body.voice,
      pcm: new Int16Array(bytes.buffer, 0, Math.floor(bytes.byteLength / 2)),
      words: body.words,
    };
  }
}
