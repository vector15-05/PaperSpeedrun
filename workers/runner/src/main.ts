// A long-running queue worker for one stage:  bun run worker <fetch|script|tts|render>
// Compose runs one container per stage from the same image.
import { closeDb, finishJob, getDb, markFailed, markStage } from "@ps/db";
import { closeQueues, enqueue, queueName, redisConnection, STAGES, StagePayload, Worker, type Stage } from "@ps/queue";
import { handleStage, isFinalFailure, type PipelineDeps } from "./pipeline.ts";
import { runStage } from "./stages.ts";

const stage = process.argv[2] as Stage;
if (!STAGES.includes(stage)) {
  console.error(`Usage: bun run worker <${STAGES.join("|")}>`);
  process.exit(1);
}

const log = (message: string) => console.log(`[worker:${stage}] ${message}`);
const db = getDb();

const deps: PipelineDeps = {
  markStage: (jobId, status, s, attempt) => markStage(db, jobId, status, s, attempt),
  runStage,
  enqueue,
  finishJob: (jobId, reel) => finishJob(db, jobId, reel),
};

const worker = new Worker<StagePayload>(
  queueName(stage),
  async (job) => {
    const payload = StagePayload.parse(job.data);
    log(`job ${payload.jobId} (${payload.arxivId}): attempt ${job.attemptsMade + 1}`);
    await handleStage(stage, payload, job.attemptsMade + 1, deps);
  },
  {
    connection: redisConnection(),
    // One job at a time per container: a small server must not run two renders at once.
    concurrency: 1,
    // Stages run for minutes; BullMQ renews the lock while the job runs.
    lockDuration: 60_000,
  },
);

worker.on("ready", () => log(`waiting for jobs on ${queueName(stage)}`));
worker.on("completed", (job) => log(`job ${job.data.jobId}: ${stage} done`));
worker.on("failed", async (job, error) => {
  if (!job) return;
  const final = isFinalFailure(error, job.attemptsMade, job.opts.attempts);
  log(`job ${job.data.jobId}: ${stage} failed${final ? "" : ", will retry"}: ${error.message}`);
  if (final) await markFailed(db, job.data.jobId, stage, error.message).catch((e) => log(`could not mark failed: ${e}`));
});
worker.on("error", (error) => log(`worker error: ${error.message}`));

// docker stop sends SIGTERM: finish the current job (or give it back) and close connections.
async function shutdown(signal: string) {
  log(`${signal}: shutting down`);
  await worker.close();
  await closeQueues();
  await closeDb();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
