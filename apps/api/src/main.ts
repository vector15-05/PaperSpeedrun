// The API server:  bun run api
import path from "node:path";
import * as db from "@ps/db";
import { closeQueues, enqueue, pingQueue } from "@ps/queue";
import { loadConfig, withTimeout } from "@ps/shared";
import { createApp } from "./app.ts";
import { loadApiConfig } from "./config.ts";

const config = loadApiConfig();
if (process.env.NODE_ENV === "production" && !process.env.IP_HASH_SALT) {
  throw new Error("Set IP_HASH_SALT in production, so stored IP hashes can't be reversed");
}

const conn = db.getDb();
const app = createApp({
  config,
  getReel: (id) => db.getReel(conn, id),
  latestReelForPaper: (arxivId) => db.latestReelForPaper(conn, arxivId),
  listReels: (options) => db.listReels(conn, options),
  getJob: (id) => db.getJob(conn, id),
  reelForJob: (jobId) => db.reelForJob(conn, jobId),
  activeJobForPaper: (arxivId) => db.activeJobForPaper(conn, arxivId),
  countJobsSince: (since, submitterHash) => db.countJobsSince(conn, since, submitterHash),
  createJob: (arxivId, submitterHash) => db.createJob(conn, arxivId, submitterHash),
  markFailed: (jobId, stage, error) => db.markFailed(conn, jobId, stage, error),
  // Redis being down shouldn't hang the request: fail it and let the user retry.
  enqueueFetch: (payload) => withTimeout(enqueue("fetch", payload), 5000, "Queueing the job"),
  checkReady: async () => {
    await Promise.all([db.pingDb(conn), pingQueue()]);
  },
  mediaRoot: path.resolve(loadConfig().DATA_DIR),
});

const server = app.listen(config.API_PORT, () => {
  console.log(`[api] listening on :${config.API_PORT}`);
});

async function shutdown(signal: string) {
  console.log(`[api] ${signal}: shutting down`);
  server.close();
  await closeQueues();
  await db.closeDb();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
