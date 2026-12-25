import { z } from "zod";

// All configuration comes from environment variables (12-factor), so the same
// code runs locally, under Compose and on Kubernetes. Bun reads .env itself.

const Env = z.object({
  DATA_DIR: z.string().min(1).default(".data"),
  TTS_URL: z.url().default("http://127.0.0.1:8000"),
  /** Kokoro voice, e.g. af_heart; unset uses the service's default. */
  TTS_VOICE: z.string().min(1).optional(),
  /** Speaking speed: 1 is Kokoro's normal pace. The script stage sizes scripts to match. */
  TTS_SPEED: z.coerce.number().min(0.5).max(2).default(1.2),
  /** Folder of gameplay clips (.mp4, .mkv, .mov, .webm) for the render stage. */
  GAMEPLAY_DIR: z.string().min(1).default("assets/gameplay"),
  /** Folder with the caption and card fonts. */
  FONTS_DIR: z.string().min(1).default("assets/fonts"),
  /** Postgres, for job status and the reel gallery (queued mode only). */
  DATABASE_URL: z.string().min(1).optional(),
  /** Redis, for the BullMQ stage queues (queued mode only). */
  REDIS_URL: z.string().min(1).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).optional(),
});

export type Config = z.infer<typeof Env>;

let cached: Config | undefined;

export function loadConfig(): Config {
  if (cached) return cached;

  // Treat `KEY=` (empty) in .env the same as an unset variable.
  const raw = Object.fromEntries(
    Object.keys(Env.shape).map((key) => [key, process.env[key] || undefined]),
  );

  const result = Env.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  cached = result.data;
  return cached;
}

/** For settings only some stages need, e.g. the Gemini key for the script stage. */
export function requireConfig<K extends keyof Config>(key: K): NonNullable<Config[K]> {
  const value = loadConfig()[key];
  if (value === undefined || value === null) {
    throw new Error(`Missing environment variable ${key} (see .env.example)`);
  }
  return value as NonNullable<Config[K]>;
}
