import { expect, test } from "bun:test";
import { firstStageToRun, isStageName, STAGES, stagesAfter } from "./plan.ts";

test("runs from the first unfinished stage", () => {
  expect(firstStageToRun([false, false, false, false])).toBe(0);
  expect(firstStageToRun([true, true, false, false])).toBe(2);
  expect(firstStageToRun([true, true, true, true])).toBe(STAGES.length);
});

test("a stage missing earlier wins over later finished ones", () => {
  // Script was deleted but tts and render outputs exist: they are stale.
  expect(firstStageToRun([true, false, true, true])).toBe(1);
});

test("--from reruns that stage and everything after it", () => {
  expect(firstStageToRun([true, true, true, true], "tts")).toBe(2);
  expect(firstStageToRun([true, true, true, true], "fetch")).toBe(0);
  // An earlier missing stage still comes first.
  expect(firstStageToRun([true, false, false, false], "render")).toBe(1);
});

test("stagesAfter lists the stages made from a stage's outputs", () => {
  expect(stagesAfter("script")).toEqual(["tts", "render"]);
  expect(stagesAfter("render")).toEqual([]);
});

test("isStageName accepts only real stages", () => {
  expect(isStageName("tts")).toBe(true);
  expect(isStageName("publish")).toBe(false);
});
