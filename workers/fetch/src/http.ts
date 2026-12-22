// All requests to arXiv go through here. arXiv asks automated clients to make
// no more than one request every 3 seconds, over a single connection.

const MIN_INTERVAL_MS = 3_000;
const MAX_ATTEMPTS = 4;
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const USER_AGENT = "PaperSpeedrun/0.1";

let nextSlot = 0;

async function waitTurn(): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, nextSlot);
  nextSlot = slot + MIN_INTERVAL_MS;
  if (slot > now) await Bun.sleep(slot - now);
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`HTTP ${status} from ${url}`);
    this.name = "HttpError";
  }
}

export class TooLargeError extends Error {
  constructor(url: string, maxBytes: number) {
    super(`Response from ${url} is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
    this.name = "TooLargeError";
  }
}

export interface Download {
  bytes: Uint8Array;
  contentType: string;
}

export async function arxivGet(url: string, maxBytes: number): Promise<Download> {
  for (let attempt = 1; ; attempt++) {
    await waitTurn();

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS) throw error;
      await Bun.sleep(backoff(attempt));
      continue;
    }

    if (response.ok) {
      return {
        bytes: await readCapped(response, url, maxBytes),
        contentType: response.headers.get("content-type") ?? "",
      };
    }

    await response.body?.cancel();
    if (!RETRYABLE.has(response.status) || attempt >= MAX_ATTEMPTS) {
      throw new HttpError(response.status, url);
    }
    await Bun.sleep(retryAfter(response) ?? backoff(attempt));
  }
}

export async function arxivGetText(url: string): Promise<string> {
  const { bytes } = await arxivGet(url, 10 * 1024 * 1024);
  return new TextDecoder().decode(bytes);
}

function backoff(attempt: number): number {
  return 5_000 * 2 ** (attempt - 1);
}

function retryAfter(response: Response): number | null {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 120) * 1_000 : null;
}

async function readCapped(response: Response, url: string, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (declared > maxBytes) {
    await response.body?.cancel();
    throw new TooLargeError(url, maxBytes);
  }
  if (!response.body) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > maxBytes) throw new TooLargeError(url, maxBytes);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
