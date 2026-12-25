import { createHmac } from "node:crypto";
import express, { type ErrorRequestHandler, type Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import type { Job, ReelFilter, ReelWithPaper } from "@ps/db";
import { InvalidArxivIdError, parseArxivId } from "@ps/shared";
import type { ApiConfig } from "./config.ts";
import { GALLERY_LICENSE_PATTERN, jobJson, reelJson } from "./gallery.ts";

// The HTTP API the web app calls (Claude.md section 7). Everything it reads or
// writes goes through ApiDeps, so tests can run it against in-memory fakes.

export interface ApiDeps {
  config: ApiConfig;
  getReel(id: string): Promise<ReelWithPaper | undefined>;
  latestReelForPaper(arxivId: string): Promise<ReelWithPaper | undefined>;
  listReels(options: { limit: number; before?: Date; filter: ReelFilter }): Promise<ReelWithPaper[]>;
  getJob(id: string): Promise<Job | undefined>;
  reelForJob(jobId: string): Promise<ReelWithPaper | undefined>;
  activeJobForPaper(arxivId: string): Promise<Job | undefined>;
  countJobsSince(since: Date, submitterHash?: string): Promise<number>;
  /** Undefined if the paper already has an active job. */
  createJob(arxivId: string, submitterHash: string): Promise<Job | undefined>;
  markFailed(jobId: string, stage: string, error: string): Promise<void>;
  enqueueFetch(payload: { jobId: string; arxivId: string }): Promise<void>;
  /** Throws if Postgres or Redis is unreachable. */
  checkReady(): Promise<void>;
  /** Folder the /media route serves reel files from (DATA_DIR). */
  mediaRoot: string;
  now?: () => Date;
}

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

const SubmitBody = z.object({ paper: z.string().min(1).max(300) });
const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(24),
  before: z.iso.datetime({ offset: true }).optional(),
});
const Uuid = z.uuid();

/** Only the two files a reel page needs; the rest of DATA_DIR stays private. */
const MEDIA_FILES = new Set(["reel.mp4", "thumbnail.jpg"]);
/** A paper folder name from paperDir(): papers/2401.12345 or papers/hep-th_9901001. */
const PAPER_DIR = /^[A-Za-z0-9._-]+$/;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

/**
 * A salted hash of the client's IP: enough to rate-limit, without storing the IP.
 * IPv4 addresses can arrive IPv6-mapped (::ffff:1.2.3.4); both forms count as one.
 */
export function hashIp(ip: string, salt: string): string {
  const normalized = ip.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, "");
  return createHmac("sha256", salt).update(normalized).digest("hex").slice(0, 32);
}

export function createApp(deps: ApiDeps) {
  const { config } = deps;
  const now = deps.now ?? (() => new Date());
  const filter: ReelFilter = { licensePattern: GALLERY_LICENSE_PATTERN, arxivIds: config.galleryExtraIds };
  const toReel = (reel: ReelWithPaper) => reelJson(reel, config.MEDIA_BASE_URL, config.galleryExtraIds);

  const app = express();
  app.disable("x-powered-by");
  // Behind Caddy, req.ip must come from X-Forwarded-For, but only from the hops we trust.
  app.set("trust proxy", config.TRUST_PROXY);

  // Security headers. The API serves only JSON and video, so its pages may not
  // run anything, be framed, or be loaded by other sites.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"] },
      },
      frameguard: { action: "deny" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      crossOriginResourcePolicy: { policy: "same-origin" },
    }),
  );

  // A general per-IP limit on the JSON routes, on top of the per-hour job limit.
  // Behind Caddy, requests without X-Forwarded-For come from inside the Compose
  // network (the web app's server-side rendering), not from visitors.
  const fromInside = (req: Request) => config.TRUST_PROXY > 0 && !req.headers["x-forwarded-for"];
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: config.REQUESTS_PER_IP_PER_MINUTE,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? "unknown"),
    skip: fromInside,
    handler: (_req, res) => {
      res.status(429).json({ error: "Too many requests. Slow down and try again in a minute." });
    },
  });
  app.use(["/jobs", "/reels"], limiter);

  app.use(express.json({ limit: "4kb" }));

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/readyz", async (_req, res) => {
    try {
      await deps.checkReady();
      res.json({ ok: true });
    } catch (error) {
      console.error(`[api] not ready: ${message(error)}`);
      res.status(503).json({ ok: false });
    }
  });

  // Submit a paper. Returns its reel if one exists, its running job if there is
  // one, and otherwise starts a job, within the per-IP and daily limits.
  app.post("/jobs", async (req, res) => {
    const body = SubmitBody.safeParse(req.body);
    if (!body.success) throw new HttpError(400, 'Send JSON like {"paper": "2401.12345"}');

    let arxivId: string;
    try {
      arxivId = parseArxivId(body.data.paper).id;
    } catch (error) {
      if (error instanceof InvalidArxivIdError) throw new HttpError(400, error.message);
      throw error;
    }

    const reel = await deps.latestReelForPaper(arxivId);
    if (reel) return void res.json({ reel: toReel(reel) });

    const active = await deps.activeJobForPaper(arxivId);
    if (active) return void res.json({ job: jobJson(active) });

    const submitter = hashIp(req.ip ?? "unknown", config.IP_HASH_SALT);
    const time = now().getTime();
    if ((await deps.countJobsSince(new Date(time - HOUR_MS), submitter)) >= config.JOBS_PER_IP_PER_HOUR) {
      throw new HttpError(429, "You've started the most reels allowed per hour. Try again later.", 3600);
    }
    if ((await deps.countJobsSince(new Date(time - DAY_MS))) >= config.DAILY_JOB_CAP) {
      throw new HttpError(503, "Today's reel budget is used up. Try again tomorrow.", 6 * 3600);
    }

    const job = await deps.createJob(arxivId, submitter);
    if (!job) {
      // Someone submitted the same paper a moment ago.
      const running = await deps.activeJobForPaper(arxivId);
      if (running) return void res.json({ job: jobJson(running) });
      throw new HttpError(409, "This paper was just submitted. Try again in a moment.");
    }

    try {
      await deps.enqueueFetch({ jobId: job.id, arxivId });
    } catch (error) {
      // Don't leave a queued job behind that no worker will ever pick up.
      console.error(`[api] could not queue job ${job.id}: ${message(error)}`);
      await deps.markFailed(job.id, "fetch", "Could not queue the job");
      throw new HttpError(503, "The queue is unavailable. Try again in a minute.");
    }
    res.status(202).location(`/jobs/${job.id}`).json({ job: jobJson(job) });
  });

  app.get("/jobs/:id", async (req, res) => {
    if (!Uuid.safeParse(req.params.id).success) throw new HttpError(404, "No such job");
    const job = await deps.getJob(req.params.id);
    if (!job) throw new HttpError(404, "No such job");
    const reel = job.status === "done" ? await deps.reelForJob(job.id) : undefined;
    res.json({ job: jobJson(job, reel), reel: reel ? toReel(reel) : null });
  });

  // The public gallery: only reels whose paper allows reusing its figures.
  app.get("/reels", async (req, res) => {
    const query = ListQuery.safeParse(req.query);
    if (!query.success) throw new HttpError(400, "Bad limit or before");
    const { limit, before } = query.data;
    const reels = await deps.listReels({ limit, before: before ? new Date(before) : undefined, filter });
    const last = reels.at(-1);
    res.json({
      reels: reels.map(toReel),
      nextBefore: reels.length === limit && last ? last.createdAt.toISOString() : null,
    });
  });

  // Any reel by ID, listed in the gallery or not.
  app.get("/reels/:id", async (req, res) => {
    if (!Uuid.safeParse(req.params.id).success) throw new HttpError(404, "No such reel");
    const reel = await deps.getReel(req.params.id);
    if (!reel) throw new HttpError(404, "No such reel");
    res.json({ reel: toReel(reel) });
  });

  // Reel files, with range requests so browsers can seek. Caddy can take this
  // over in production; the URLs stay the same.
  app.get("/media/papers/:dir/render/:file", (req, res, next) => {
    const { dir, file } = req.params;
    if (!PAPER_DIR.test(dir) || dir === "." || dir === ".." || !MEDIA_FILES.has(file)) {
      throw new HttpError(404, "Not found");
    }
    res.sendFile(`papers/${dir}/render/${file}`, { root: deps.mediaRoot, maxAge: "1h" }, (error) => {
      if (!error) return;
      if (res.headersSent) return next(error);
      next((error as { status?: number }).status === 404 ? new HttpError(404, "Not found") : error);
    });
  });

  app.use((_req, _res) => {
    throw new HttpError(404, "Not found");
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HttpError) {
      if (error.retryAfterSeconds) res.set("Retry-After", String(error.retryAfterSeconds));
      return void res.status(error.status).json({ error: error.message });
    }
    // Body-parser errors (bad JSON, too large) carry a 4xx status.
    const status = (error as { status?: number }).status;
    if (status && status >= 400 && status < 500) {
      return void res.status(status).json({ error: "Bad request" });
    }
    console.error(`[api] ${message(error)}`);
    res.status(500).json({ error: "Something went wrong" });
  };
  app.use(onError);

  return app;
}

function message(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}
