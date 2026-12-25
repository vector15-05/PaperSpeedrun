import { z } from "zod";

// API settings, from environment variables like the rest of the system.

const Env = z.object({
  API_PORT: z.coerce.number().int().positive().default(3001),
  /** API requests one IP may make per minute (job polling is 20 a minute per open tab). */
  REQUESTS_PER_IP_PER_MINUTE: z.coerce.number().int().positive().default(120),
  /** New jobs one IP may start per hour. */
  JOBS_PER_IP_PER_HOUR: z.coerce.number().int().nonnegative().default(3),
  /** New jobs everyone together may start per 24 hours: caps the Gemini bill. */
  DAILY_JOB_CAP: z.coerce.number().int().nonnegative().default(20),
  /** Mixed into the IP hash so stored hashes can't be reversed by guessing IPs. */
  IP_HASH_SALT: z.string().min(1).default("paperspeedrun-dev-salt"),
  /** How many reverse proxies (Caddy) sit in front of the API; 0 when called directly. */
  TRUST_PROXY: z.coerce.number().int().nonnegative().default(0),
  /** Where reel files are served from: the API's own /media locally, Caddy in production. */
  MEDIA_BASE_URL: z.string().default("/media"),
  /** Papers whose own notice allows reusing their figures (e.g. 1706.03762), comma separated. */
  GALLERY_EXTRA_IDS: z.string().default(""),
});

export type ApiConfig = z.infer<typeof Env> & { galleryExtraIds: string[] };

export function loadApiConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  const raw = Object.fromEntries(Object.keys(Env.shape).map((key) => [key, env[key] || undefined]));
  const result = Env.safeParse(raw);
  if (!result.success) throw new Error(`Invalid API environment:\n${z.prettifyError(result.error)}`);
  const galleryExtraIds = result.data.GALLERY_EXTRA_IDS.split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return { ...result.data, galleryExtraIds };
}
