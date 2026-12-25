import { nextStage, STAGE_STATUS, type Stage, type StagePayload } from "@ps/queue";

// What happens when a stage's job comes off its queue, independent of BullMQ and
// Postgres so it can be tested with fakes. main.ts wires in the real ones.

export interface ReelInfo {
  arxivId: string;
  videoKey: string;
  thumbnailKey: string;
  durationSeconds: number;
  sizeBytes: number;
}

export interface PipelineDeps {
  markStage(jobId: string, status: (typeof STAGE_STATUS)[Stage], stage: Stage, attempt: number): Promise<void>;
  /** Runs the stage; render returns the finished reel. */
  runStage(stage: Stage, arxivId: string): Promise<ReelInfo | void>;
  enqueue(stage: Stage, payload: StagePayload): Promise<void>;
  finishJob(jobId: string, reel: ReelInfo): Promise<void>;
}

/**
 * Mark the job as in this stage, run it, then hand over: queue the next stage,
 * or after render record the reel and close the job. If the stage throws,
 * nothing is handed over and BullMQ retries it (stages are idempotent).
 */
export async function handleStage(
  stage: Stage,
  payload: StagePayload,
  attempt: number,
  deps: PipelineDeps,
): Promise<void> {
  await deps.markStage(payload.jobId, STAGE_STATUS[stage], stage, attempt);
  const reel = await deps.runStage(stage, payload.arxivId);

  const next = nextStage(stage);
  if (next) {
    await deps.enqueue(next, payload);
  } else {
    if (!reel) throw new Error(`The ${stage} stage returned no reel`);
    await deps.finishJob(payload.jobId, reel);
  }
}

/** True when BullMQ will not try this job again. */
export function isFinalFailure(error: Error, attemptsMade: number, attempts: number | undefined): boolean {
  return error.name === "UnrecoverableError" || attemptsMade >= (attempts ?? 1);
}
