import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import type { Job, Paper, ReelFilter, ReelWithPaper } from "@ps/db";
import { createApp, hashIp, type ApiDeps } from "./app.ts";
import { loadApiConfig } from "./config.ts";
import { inGallery, publicError } from "./gallery.ts";

const NOW = new Date("2026-12-25T12:00:00Z");
const CC_BY = "http://creativecommons.org/licenses/by/4.0/";
const ARXIV_LICENSE = "http://arxiv.org/licenses/nonexclusive-distrib/1.0/";

function paper(arxivId: string, license: string | null): Paper {
  return {
    arxivId,
    version: 1,
    title: `Paper ${arxivId}`,
    authors: ["A. Author"],
    abstract: "",
    primaryCategory: "cs.LG",
    license,
    publishedAt: NOW,
    fetchedAt: NOW,
  };
}

function job(id: string, arxivId: string, overrides: Partial<Job> = {}): Job {
  return {
    id,
    arxivId,
    status: "queued",
    currentStage: null,
    attempts: 0,
    error: null,
    submitterHash: null,
    createdAt: NOW,
    updatedAt: NOW,
    finishedAt: null,
    ...overrides,
  };
}

function reel(id: string, jobId: string, p: Paper, createdAt = NOW): ReelWithPaper {
  const dir = `papers/${p.arxivId}/render`;
  return {
    id,
    jobId,
    arxivId: p.arxivId,
    videoKey: `${dir}/reel.mp4`,
    thumbnailKey: `${dir}/thumbnail.jpg`,
    durationSeconds: 77.9,
    sizeBytes: 1000,
    knownIssues: [],
    createdAt,
    paper: p,
  };
}

// Response bodies are checked by the assertions themselves.
const json = (res: Response): Promise<any> => res.json();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// An in-memory stand-in for Postgres and the queue.
class FakeStore {
  jobs: Job[] = [];
  reels: ReelWithPaper[] = [];
  enqueued: { jobId: string; arxivId: string }[] = [];
  failed: { jobId: string; error: string }[] = [];
  listCalls: { limit: number; before?: Date; filter: ReelFilter }[] = [];
  enqueueError: Error | null = null;
  createRace = false;

  deps(mediaRoot: string, env: Record<string, string> = {}): ApiDeps {
    return {
      config: loadApiConfig({ GALLERY_EXTRA_IDS: "1706.03762", ...env }),
      getReel: async (id) => this.reels.find((r) => r.id === id),
      latestReelForPaper: async (arxivId) => this.reels.find((r) => r.arxivId === arxivId),
      listReels: async (options) => {
        this.listCalls.push(options);
        return this.reels.slice(0, options.limit);
      },
      getJob: async (id) => this.jobs.find((j) => j.id === id),
      reelForJob: async (jobId) => this.reels.find((r) => r.jobId === jobId),
      activeJobForPaper: async (arxivId) =>
        this.jobs.find((j) => j.arxivId === arxivId && j.status !== "done" && j.status !== "failed"),
      countJobsSince: async (since, hash) =>
        this.jobs.filter((j) => j.createdAt >= since && (hash === undefined || j.submitterHash === hash)).length,
      createJob: async (arxivId, submitterHash) => {
        if (this.createRace) {
          this.jobs.push(job(uuid(900), arxivId, { status: "fetching" }));
          return undefined;
        }
        const created = job(uuid(this.jobs.length + 1), arxivId, { submitterHash });
        this.jobs.push(created);
        return created;
      },
      markFailed: async (jobId, _stage, error) => {
        this.failed.push({ jobId, error });
      },
      enqueueFetch: async (payload) => {
        if (this.enqueueError) throw this.enqueueError;
        this.enqueued.push(payload);
      },
      checkReady: async () => {},
      mediaRoot,
      now: () => NOW,
    };
  }
}

let mediaRoot: string;
let store: FakeStore;
let server: Server | undefined;
let base: string;

async function start(env: Record<string, string> = {}) {
  server?.close();
  server = createApp(store.deps(mediaRoot, env)).listen(0);
  await new Promise((resolve) => server!.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  base = `http://127.0.0.1:${address.port}`;
}

const submit = (body: unknown) =>
  fetch(`${base}/jobs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeAll(async () => {
  mediaRoot = await mkdtemp(path.join(tmpdir(), "ps-api-"));
  await mkdir(path.join(mediaRoot, "papers/2401.12345/render"), { recursive: true });
  await writeFile(path.join(mediaRoot, "papers/2401.12345/render/reel.mp4"), "0123456789");
  await writeFile(path.join(mediaRoot, "papers/2401.12345/render/script.json"), "{}");
});

afterAll(async () => {
  server?.close();
  await rm(mediaRoot, { recursive: true, force: true });
});

beforeEach(async () => {
  store = new FakeStore();
  await start();
});

describe("POST /jobs", () => {
  test("starts a job for a new paper and queues the fetch stage", async () => {
    const res = await submit({ paper: "https://arxiv.org/abs/2401.12345v2" });
    expect(res.status).toBe(202);
    const body = await json(res);
    expect(body.job).toMatchObject({ arxivId: "2401.12345", status: "queued", reelId: null });
    expect(res.headers.get("location")).toBe(`/jobs/${body.job.id}`);
    expect(store.enqueued).toEqual([{ jobId: body.job.id, arxivId: "2401.12345" }]);
    // The IP is stored only as a salted hash.
    expect(store.jobs[0]!.submitterHash).toMatch(/^[0-9a-f]{32}$/);
    expect(body.job).not.toHaveProperty("submitterHash");
  });

  test("rejects input that isn't an arXiv ID or URL", async () => {
    const res = await submit({ paper: "https://example.com/abs/2401.12345" });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toContain("Not a recognizable arXiv ID");
    expect(store.jobs).toHaveLength(0);
  });

  test("rejects a missing field and malformed JSON", async () => {
    expect((await submit({ url: "2401.12345" })).status).toBe(400);
    const bad = await submit("{not json");
    expect(bad.status).toBe(400);
    expect(await json(bad)).toEqual({ error: "Bad request" });
  });

  test("returns the existing reel instead of making another", async () => {
    store.reels.push(reel(uuid(50), uuid(5), paper("2401.12345", CC_BY)));
    const res = await submit({ paper: "2401.12345" });
    expect(res.status).toBe(200);
    expect((await json(res)).reel).toMatchObject({ id: uuid(50), inGallery: true });
    expect(store.jobs).toHaveLength(0);
  });

  test("returns the running job for a paper already in progress", async () => {
    store.jobs.push(job(uuid(7), "2401.12345", { status: "scripting" }));
    const res = await submit({ paper: "arXiv:2401.12345" });
    expect(res.status).toBe(200);
    expect((await json(res)).job).toMatchObject({ id: uuid(7), status: "scripting" });
    expect(store.enqueued).toHaveLength(0);
  });

  test("returns the other job when two submissions of a paper race", async () => {
    store.createRace = true;
    const res = await submit({ paper: "2401.12345" });
    expect(res.status).toBe(200);
    expect((await json(res)).job.id).toBe(uuid(900));
    expect(store.enqueued).toHaveLength(0);
  });

  test("limits jobs per IP per hour", async () => {
    await start({ JOBS_PER_IP_PER_HOUR: "2" });
    expect((await submit({ paper: "2401.00001" })).status).toBe(202);
    expect((await submit({ paper: "2401.00002" })).status).toBe(202);
    const res = await submit({ paper: "2401.00003" });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("3600");
    expect(store.jobs).toHaveLength(2);
  });

  test("counts only the last hour toward the per-IP limit", async () => {
    await start({ JOBS_PER_IP_PER_HOUR: "1" });
    const hash = hashIp("127.0.0.1", loadApiConfig({}).IP_HASH_SALT);
    const earlier = new Date(NOW.getTime() - 2 * 3600_000);
    store.jobs.push(job(uuid(80), "2401.00009", { status: "done", submitterHash: hash, createdAt: earlier }));
    expect((await submit({ paper: "2401.00001" })).status).toBe(202);
  });

  test("stops at the daily cap across all submitters", async () => {
    await start({ DAILY_JOB_CAP: "1" });
    store.jobs.push(job(uuid(81), "2401.00009", { status: "done", submitterHash: "someone-else" }));
    const res = await submit({ paper: "2401.00001" });
    expect(res.status).toBe(503);
    expect((await json(res)).error).toContain("budget");
  });

  test("fails the job if it can't be queued, so the paper isn't blocked", async () => {
    store.enqueueError = new Error("Redis down");
    const res = await submit({ paper: "2401.12345" });
    expect(res.status).toBe(503);
    expect(store.failed).toEqual([{ jobId: store.jobs[0]!.id, error: "Could not queue the job" }]);
  });
});

describe("GET /jobs/:id", () => {
  test("returns 404 for unknown and malformed IDs", async () => {
    expect((await fetch(`${base}/jobs/${uuid(1)}`)).status).toBe(404);
    expect((await fetch(`${base}/jobs/not-a-uuid`)).status).toBe(404);
  });

  test("includes the reel once the job is done", async () => {
    store.jobs.push(job(uuid(3), "2401.12345", { status: "done", finishedAt: NOW }));
    store.reels.push(reel(uuid(30), uuid(3), paper("2401.12345", ARXIV_LICENSE)));
    const body = await json(await fetch(`${base}/jobs/${uuid(3)}`));
    expect(body.job).toMatchObject({ status: "done", reelId: uuid(30) });
    expect(body.reel).toMatchObject({
      id: uuid(30),
      videoUrl: "/media/papers/2401.12345/render/reel.mp4",
      absUrl: "https://arxiv.org/abs/2401.12345",
      inGallery: false,
    });
  });

  test("has no reel while the job runs", async () => {
    store.jobs.push(job(uuid(4), "2401.12345", { status: "tts", currentStage: "tts", attempts: 2 }));
    const body = await json(await fetch(`${base}/jobs/${uuid(4)}`));
    expect(body).toMatchObject({ job: { status: "tts", attempts: 2 }, reel: null });
  });
});

describe("GET /reels", () => {
  test("lists with the gallery filter and pages by createdAt", async () => {
    store.reels.push(reel(uuid(1), uuid(11), paper("2401.00001", CC_BY), new Date("2026-12-24T00:00:00Z")));
    store.reels.push(reel(uuid(2), uuid(12), paper("2401.00002", CC_BY), new Date("2026-12-23T00:00:00Z")));
    const body = await json(await fetch(`${base}/reels?limit=2&before=2026-12-25T00:00:00.000Z`));
    expect(body.reels.map((r: { id: string }) => r.id)).toEqual([uuid(1), uuid(2)]);
    expect(body.nextBefore).toBe("2026-12-23T00:00:00.000Z");
    expect(store.listCalls[0]).toMatchObject({
      limit: 2,
      before: new Date("2026-12-25T00:00:00Z"),
      filter: { arxivIds: ["1706.03762"] },
    });
  });

  test("has no next page when the page isn't full", async () => {
    const body = await json(await fetch(`${base}/reels`));
    expect(body).toEqual({ reels: [], nextBefore: null });
    expect(store.listCalls[0]!.limit).toBe(24);
  });

  test("rejects a bad limit or cursor", async () => {
    expect((await fetch(`${base}/reels?limit=500`)).status).toBe(400);
    expect((await fetch(`${base}/reels?before=yesterday`)).status).toBe(400);
  });

  test("serves an unlisted reel by ID", async () => {
    store.reels.push(reel(uuid(9), uuid(19), paper("2401.00009", ARXIV_LICENSE)));
    const body = await json(await fetch(`${base}/reels/${uuid(9)}`));
    expect(body.reel).toMatchObject({ id: uuid(9), inGallery: false });
    expect((await fetch(`${base}/reels/${uuid(10)}`)).status).toBe(404);
  });
});

describe("/media", () => {
  test("serves a reel with range requests", async () => {
    const res = await fetch(`${base}/media/papers/2401.12345/render/reel.mp4`, { headers: { range: "bytes=2-5" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(await res.text()).toBe("2345");
  });

  test("serves nothing but the reel and thumbnail", async () => {
    expect((await fetch(`${base}/media/papers/2401.12345/render/script.json`)).status).toBe(404);
    expect((await fetch(`${base}/media/papers/2401.12345/render/thumbnail.jpg`)).status).toBe(404);
    expect((await fetch(`${base}/media/papers/..%2F..%2Fetc/render/reel.mp4`)).status).toBe(404);
    expect((await fetch(`${base}/media/papers/../render/reel.mp4`)).status).toBe(404);
  });
});

test("health and unknown routes", async () => {
  expect(await json(await fetch(`${base}/healthz`))).toEqual({ ok: true });
  expect(await json(await fetch(`${base}/readyz`))).toEqual({ ok: true });
  const res = await fetch(`${base}/nope`);
  expect(res.status).toBe(404);
  expect(await json(res)).toEqual({ error: "Not found" });
});

test("an IPv4 address and its IPv6-mapped form hash the same", () => {
  expect(hashIp("::ffff:172.22.0.1", "salt")).toBe(hashIp("172.22.0.1", "salt"));
  expect(hashIp("::ffff:abcd", "salt")).not.toBe(hashIp("abcd", "salt"));
});

describe("security", () => {
  test("sends security headers", async () => {
    const res = await fetch(`${base}/healthz`);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(res.headers.get("x-powered-by")).toBeNull();
  });

  test("limits requests per IP per minute on the JSON routes", async () => {
    await start({ REQUESTS_PER_IP_PER_MINUTE: "3" });
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await fetch(`${base}/reels`)).status);
    expect(codes).toEqual([200, 200, 200, 429]);
    // Health checks aren't limited.
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
  });

  test("doesn't limit the web app's own server-side requests behind a proxy", async () => {
    await start({ REQUESTS_PER_IP_PER_MINUTE: "1", TRUST_PROXY: "1" });
    for (let i = 0; i < 3; i++) expect((await fetch(`${base}/reels`)).status).toBe(200);
    const viaProxy = () => fetch(`${base}/reels`, { headers: { "x-forwarded-for": "198.51.100.7" } });
    expect((await viaProxy()).status).toBe(200);
    expect((await viaProxy()).status).toBe(429);
  });

  test("removes file paths from public errors, but keeps URLs", () => {
    expect(publicError("ENOENT: no such file '/data/papers/2401.1/tts/narration.wav'")).toBe(
      "ENOENT: no such file '<path>'",
    );
    expect(publicError("HTTP 503 from https://export.arxiv.org/api/query?id_list=1")).toBe(
      "HTTP 503 from https://export.arxiv.org/api/query?id_list=1",
    );
    expect(publicError("arXiv has no paper 2401.99999")).toBe("arXiv has no paper 2401.99999");
    expect(publicError("x".repeat(600))?.length).toBe(501);
    expect(publicError(null)).toBeNull();
  });
});

describe("inGallery", () => {
  test.each([
    [CC_BY, true],
    ["http://creativecommons.org/licenses/by-sa/4.0/", true],
    ["http://creativecommons.org/licenses/by-nc-sa/4.0/", true],
    ["http://creativecommons.org/publicdomain/zero/1.0/", true],
    ["http://creativecommons.org/licenses/by-nd/4.0/", false],
    ["http://creativecommons.org/licenses/by-nc-nd/4.0/", false],
    [ARXIV_LICENSE, false],
    [null, false],
  ])("%s -> %p", (license, expected) => {
    expect(inGallery(license, "2401.12345", [])).toBe(expected);
  });

  test("lists papers named in GALLERY_EXTRA_IDS whatever their license", () => {
    expect(inGallery(ARXIV_LICENSE, "1706.03762", ["1706.03762"])).toBe(true);
  });
});
