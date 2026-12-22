import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { stageKey } from "./keys.ts";
import { LocalStorage } from "./local.ts";
import { getJson, putJson } from "./storage.ts";

const root = await mkdtemp(path.join(tmpdir(), "ps-storage-"));
const storage = new LocalStorage(root);
afterAll(() => rm(root, { recursive: true, force: true }));

test("stageKey keeps old-style IDs in one folder", () => {
  expect(stageKey("hep-th/9901001", "fetch", "metadata.json")).toBe(
    "papers/hep-th_9901001/fetch/metadata.json",
  );
  expect(stageKey("2401.12345", "tts")).toBe("papers/2401.12345/tts/");
});

test("put, get, list and removePrefix", async () => {
  await putJson(storage, "papers/x/fetch/metadata.json", { title: "T" });
  await storage.put("papers/x/fetch/figures/fig1.png", new Uint8Array([1, 2, 3]));
  await storage.put("papers/x/script/script.json", "{}");

  expect(await getJson(storage, "papers/x/fetch/metadata.json")).toEqual({ title: "T" });
  expect(await storage.get("papers/x/fetch/figures/fig1.png")).toEqual(new Uint8Array([1, 2, 3]));
  expect(await storage.list("papers/x/fetch/")).toEqual([
    "papers/x/fetch/figures/fig1.png",
    "papers/x/fetch/metadata.json",
  ]);
  expect(await storage.list("papers/missing/")).toEqual([]);

  await storage.removePrefix("papers/x/fetch/");
  expect(await storage.exists("papers/x/fetch/metadata.json")).toBe(false);
  expect(await storage.exists("papers/x/script/script.json")).toBe(true);
});

test("rejects keys that escape the root", async () => {
  await expect(storage.put("../outside.txt", "no")).rejects.toThrow("Invalid storage key");
  await expect(storage.put("/etc/passwd", "no")).rejects.toThrow("Invalid storage key");
});
