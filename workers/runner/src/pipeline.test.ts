import { expect, test } from "bun:test";
import type { Stage, StagePayload } from "@ps/queue";
import { handleStage, isFinalFailure, type PipelineDeps, type ReelInfo } from "./pipeline.ts";

const payload: StagePayload = { jobId: "8a6e0804-2bd0-4672-b79a-d81d7f5e2000", arxivId: "2312.00752" };
const reel: ReelInfo = {
  arxivId: "2312.00752",
  videoKey: "papers/2312.00752/render/reel.mp4",
  thumbnailKey: "papers/2312.00752/render/thumbnail.jpg",
  durationSeconds: 70.9,
  sizeBytes: 32_600_000,
};

/** Fake deps that record every call in order. */
function fakes(runResult?: ReelInfo | Error) {
  const calls: string[] = [];
  const deps: PipelineDeps = {
    markStage: async (jobId, status, stage, attempt) => void calls.push(`mark ${status} ${stage} #${attempt}`),
    runStage: async (stage: Stage) => {
      calls.push(`run ${stage}`);
      if (runResult instanceof Error) throw runResult;
      return runResult;
    },
    enqueue: async (stage) => void calls.push(`enqueue ${stage}`),
    finishJob: async (jobId, r) => void calls.push(`finish ${r.videoKey}`),
  };
  return { calls, deps };
}

test("a stage marks the job, runs, then queues the next stage", async () => {
  const { calls, deps } = fakes();
  await handleStage("script", payload, 1, deps);
  expect(calls).toEqual(["mark scripting script #1", "run script", "enqueue tts"]);
});

test("render records the reel and closes the job instead of queueing", async () => {
  const { calls, deps } = fakes(reel);
  await handleStage("render", payload, 2, deps);
  expect(calls).toEqual(["mark rendering render #2", "run render", `finish ${reel.videoKey}`]);
});

test("a failing stage hands nothing over, so BullMQ can retry it", async () => {
  const { calls, deps } = fakes(new Error("Gemini is overloaded"));
  await expect(handleStage("script", payload, 1, deps)).rejects.toThrow("Gemini is overloaded");
  expect(calls).toEqual(["mark scripting script #1", "run script"]);
});

test("render without a reel is an error, not a silent success", async () => {
  const { deps } = fakes();
  await expect(handleStage("render", payload, 1, deps)).rejects.toThrow("returned no reel");
});

test("a failure is final when attempts run out or the error is unrecoverable", () => {
  expect(isFinalFailure(new Error("x"), 1, 3)).toBe(false);
  expect(isFinalFailure(new Error("x"), 3, 3)).toBe(true);
  const unrecoverable = Object.assign(new Error("bad id"), { name: "UnrecoverableError" });
  expect(isFinalFailure(unrecoverable, 1, 3)).toBe(true);
});
