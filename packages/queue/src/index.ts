import { Queue, type JobsOptions } from "bullmq";
import { z } from "zod";
import { requireConfig, withTimeout } from "@ps/shared";

// Workers use these from here, so this package alone owns the BullMQ version.
export { UnrecoverableError, Worker } from "bullmq";

// One BullMQ queue per stage (Claude.md section 7). A job carries only IDs;
// everything else is read from Postgres and storage. Each worker queues the
// next stage itself when it finishes.

export const STAGES = ["fetch", "script", "tts", "render"] as const;
export type Stage = (typeof STAGES)[number];

/** The job status shown while each stage runs. */
export const STAGE_STATUS = {
  fetch: "fetching",
  script: "scripting",
  tts: "tts",
  render: "rendering",
} as const satisfies Record<Stage, string>;

export const StagePayload = z.object({
  jobId: z.uuid(),
  arxivId: z.string().min(1),
});
export type StagePayload = z.infer<typeof StagePayload>;

export function nextStage(stage: Stage): Stage | null {
  return STAGES[STAGES.indexOf(stage) + 1] ?? null;
}

export function queueName(stage: Stage): string {
  return `stage-${stage}`;
}

/**
 * Retries per stage, with exponential backoff (30 s, 60 s, ...). The script
 * stage already retries Gemini five times itself, so BullMQ adds only one more.
 */
const ATTEMPTS: Record<Stage, number> = { fetch: 3, script: 2, tts: 3, render: 3 };

export function jobOptions(stage: Stage, jobId: string): JobsOptions {
  return {
    // One BullMQ job per pipeline job and stage: adding it twice is a no-op.
    jobId: `${jobId}-${stage}`,
    attempts: ATTEMPTS[stage],
    backoff: { type: "exponential", delay: 30_000 },
    removeOnComplete: { age: 7 * 24 * 3600 },
    removeOnFail: { age: 30 * 24 * 3600 },
  };
}

/** BullMQ wants a Redis connection that never gives up on a command. */
export function redisConnection() {
  return { url: requireConfig("REDIS_URL"), maxRetriesPerRequest: null };
}

const queues = new Map<Stage, Queue<StagePayload>>();

export function getQueue(stage: Stage): Queue<StagePayload> {
  let queue = queues.get(stage);
  if (!queue) {
    queue = new Queue<StagePayload>(queueName(stage), { connection: redisConnection() });
    queues.set(stage, queue);
  }
  return queue;
}

export async function enqueue(stage: Stage, payload: StagePayload): Promise<void> {
  await getQueue(stage).add(stage, StagePayload.parse(payload), jobOptions(stage, payload.jobId));
}

/** Throws if Redis can't be reached. (Commands wait for Redis indefinitely, hence the timeout.) */
export async function pingQueue(timeoutMs = 2000): Promise<void> {
  await withTimeout(getQueue("fetch").count(), timeoutMs, "Redis ping");
}

export async function closeQueues(): Promise<void> {
  await Promise.all([...queues.values()].map((queue) => queue.close()));
  queues.clear();
}
