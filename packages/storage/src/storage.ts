import { loadConfig } from "@ps/shared";
import { LocalStorage } from "./local.ts";

/**
 * Object storage keyed by paths like papers/2401.12345/fetch/metadata.json.
 * Phase 0 uses the local disk; Phase 1 adds an S3/MinIO version with the same methods.
 */
export interface Storage {
  put(key: string, body: string | Uint8Array): Promise<void>;
  /** Upload a file that a tool such as ffmpeg wrote to disk. */
  putFile(key: string, sourcePath: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  getText(key: string): Promise<string>;
  exists(key: string): Promise<boolean>;
  /** All keys under a prefix, sorted. */
  list(prefix: string): Promise<string[]>;
  /** Delete everything under a prefix, so a rerun of a stage starts clean. */
  removePrefix(prefix: string): Promise<void>;
  /**
   * A local file path for tools that need one (ffmpeg). Local storage returns the
   * file itself; the S3 version will download to a temp file.
   */
  toLocalFile(key: string): Promise<string>;
}

export async function putJson(storage: Storage, key: string, value: unknown): Promise<void> {
  await storage.put(key, JSON.stringify(value, null, 2) + "\n");
}

export async function getJson(storage: Storage, key: string): Promise<unknown> {
  return JSON.parse(await storage.getText(key));
}

export function createStorage(): Storage {
  return new LocalStorage(loadConfig().DATA_DIR);
}
