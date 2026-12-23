import { mkdir } from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "@ps/shared";

// make-reel starts the local TTS service itself when it isn't running, so the
// whole pipeline is one command. Kokoro loads while fetch and script run.

const SERVICE_DIR = path.resolve(import.meta.dir, "../services/tts-service");
const READY_TIMEOUT_MS = 180_000;
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

type Status = "ready" | "starting" | "down";

async function status(baseUrl: string): Promise<Status> {
  try {
    const response = await fetch(`${baseUrl}/readyz`, { signal: AbortSignal.timeout(2_000) });
    return response.ok ? "ready" : "starting";
  } catch {
    return "down";
  }
}

export interface TtsService {
  /** Resolves once the service answers /readyz. */
  ready: Promise<void>;
  /** Stops the service if make-reel started it. */
  stop(): void;
}

export async function ensureTtsService(log: (message: string) => void): Promise<TtsService> {
  const { TTS_URL, DATA_DIR } = loadConfig();
  const url = new URL(TTS_URL);
  const base = TTS_URL.replace(/\/+$/, "");

  if ((await status(base)) !== "down") {
    log(`using the TTS service already running at ${base}`);
    return { ready: waitReady(base, () => null), stop: () => {} };
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`The TTS service at ${base} is not reachable.`);
  }

  const logFile = path.resolve(DATA_DIR, "logs/tts-service.log");
  await mkdir(path.dirname(logFile), { recursive: true });
  // The shell sends stdout and stderr to one log file; exec makes uv the process
  // that stop() signals (uv passes the signal on to uvicorn).
  const proc = Bun.spawn(
    [
      "sh",
      "-c",
      'exec uv run uvicorn app:app --host "$1" --port "$2" >"$3" 2>&1',
      "sh",
      url.hostname,
      url.port || "80",
      logFile,
    ],
    { cwd: SERVICE_DIR, stdout: "ignore", stderr: "ignore" },
  );
  log(`started the TTS service (log: ${path.relative(process.cwd(), logFile)})`);

  const exited = () => (proc.exitCode === null && proc.signalCode === null ? null : logFile);
  return {
    ready: waitReady(base, exited),
    stop: () => proc.kill(),
  };
}

/** Poll /readyz; fail early if the service process died (`exited` returns its log file). */
async function waitReady(base: string, exited: () => string | null): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if ((await status(base)) === "ready") return;
    const logFile = exited();
    if (logFile) {
      const tail = (await Bun.file(logFile).text()).trim().split("\n").slice(-5).join("\n");
      throw new Error(`The TTS service stopped while starting:\n${tail}`);
    }
    await Bun.sleep(1_000);
  }
  throw new Error(`The TTS service at ${base} was not ready after ${READY_TIMEOUT_MS / 1000} s.`);
}
