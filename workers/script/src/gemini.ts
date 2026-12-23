import { ApiError, createPartFromBase64, createPartFromUri, GoogleGenAI, type Part } from "@google/genai";
import { requireConfig } from "@ps/shared";

/** PDFs larger than this go through the Files API instead of inside the request. */
const INLINE_PDF_LIMIT = 15 * 1024 * 1024;

export function createClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: requireConfig("GEMINI_API_KEY"),
    // Retries happen in withRetry below, where they are logged.
    httpOptions: { retryOptions: { attempts: 1 } },
  });
}

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const MAX_CALL_ATTEMPTS = 5;
/** Gemini can take minutes under heavy load; past this, give up on the request and retry. */
const CALL_TIMEOUT_MS = 240_000;

/**
 * Retry a Gemini call on overload (503), rate limits (429), server errors and
 * timeouts, waiting 4, 8, 16, 32 s (with jitter) and logging each retry.
 * Overload spikes often last longer than a few seconds.
 */
export async function withRetry<T>(
  call: (signal: AbortSignal) => Promise<T>,
  log: (message: string) => void,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const signal = AbortSignal.timeout(CALL_TIMEOUT_MS);
    try {
      return await call(signal);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : undefined;
      const timedOut = signal.aborted;
      const retryable = timedOut || (status !== undefined && RETRYABLE_STATUS.has(status));
      const reason = timedOut ? `no answer after ${CALL_TIMEOUT_MS / 1000} s` : `Gemini returned ${status}`;
      if (!retryable) throw error;
      if (attempt >= MAX_CALL_ATTEMPTS) {
        const hint = status === 429 ? "the API quota is used up" : "Gemini is overloaded";
        throw new Error(`Gave up after ${attempt} attempts (last: ${reason}); ${hint}, try again in a few minutes.`, {
          cause: error,
        });
      }

      const delay = Math.round(4_000 * 2 ** (attempt - 1) * (0.75 + Math.random() / 2));
      log(`${reason}; retrying in ${(delay / 1000).toFixed(1)} s`);
      await Bun.sleep(delay);
    }
  }
}

export interface PdfPart {
  part: Part;
  /** Deletes the uploaded copy, if there is one. */
  cleanup: () => Promise<void>;
}

export async function pdfPart(ai: GoogleGenAI, pdf: Uint8Array): Promise<PdfPart> {
  if (pdf.byteLength <= INLINE_PDF_LIMIT) {
    return {
      part: createPartFromBase64(Buffer.from(pdf).toString("base64"), "application/pdf"),
      cleanup: async () => {},
    };
  }
  const file = await ai.files.upload({
    file: new Blob([pdf], { type: "application/pdf" }),
    config: { mimeType: "application/pdf" },
  });
  if (!file.uri || !file.name) throw new Error("Gemini file upload returned no URI");
  const name = file.name;
  return {
    part: createPartFromUri(file.uri, "application/pdf"),
    cleanup: async () => {
      await ai.files.delete({ name }).catch(() => {});
    },
  };
}

export interface Usage {
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
}

export function addUsage(
  total: Usage,
  meta: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } | undefined,
): Usage {
  return {
    promptTokens: total.promptTokens + (meta?.promptTokenCount ?? 0),
    outputTokens: total.outputTokens + (meta?.candidatesTokenCount ?? 0),
    thinkingTokens: total.thinkingTokens + (meta?.thoughtsTokenCount ?? 0),
  };
}
