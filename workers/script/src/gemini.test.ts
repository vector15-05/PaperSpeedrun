import { expect, test } from "bun:test";
import { ApiError } from "@google/genai";
import { withRetry } from "./gemini.ts";

test("withRetry retries 503s and logs each retry", async () => {
  const logs: string[] = [];
  let calls = 0;
  const result = await withRetry(async () => {
    calls++;
    if (calls < 2) throw new ApiError({ message: "busy", status: 503 });
    return "ok";
  }, (message) => logs.push(message));
  expect(result).toBe("ok");
  expect(calls).toBe(2);
  expect(logs[0]).toStartWith("Gemini returned 503; retrying in");
});

test("withRetry does not retry client errors", async () => {
  let calls = 0;
  const failing = withRetry(async () => {
    calls++;
    throw new ApiError({ message: "bad request", status: 400 });
  }, () => {});
  await expect(failing).rejects.toThrow("bad request");
  expect(calls).toBe(1);
});
