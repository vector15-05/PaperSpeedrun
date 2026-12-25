import { expect, test } from "bun:test";
import { jobOptions, nextStage, StagePayload } from "./index.ts";

test("stages run fetch → script → tts → render", () => {
  expect(nextStage("fetch")).toBe("script");
  expect(nextStage("tts")).toBe("render");
  expect(nextStage("render")).toBeNull();
});

test("each pipeline job gets one BullMQ job per stage, with retries", () => {
  const options = jobOptions("render", "8a6e0804-2bd0-4672-b79a-d81d7f5e2000");
  expect(options.jobId).toBe("8a6e0804-2bd0-4672-b79a-d81d7f5e2000-render");
  expect(options.attempts).toBe(3);
  expect(jobOptions("script", "x").attempts).toBe(2);
});

test("payloads carry only a job UUID and an arXiv ID", () => {
  expect(StagePayload.safeParse({ jobId: "not-a-uuid", arxivId: "2312.00752" }).success).toBe(false);
  expect(StagePayload.safeParse({ jobId: "8a6e0804-2bd0-4672-b79a-d81d7f5e2000", arxivId: "2312.00752" }).success).toBe(true);
});
