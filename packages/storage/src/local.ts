import { copyFile, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Storage } from "./storage.ts";

/** Phase 0: keys map to files under a local directory (DATA_DIR). */
export class LocalStorage implements Storage {
  readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  private resolve(key: string): string {
    const normalized = path.posix.normalize(key);
    if (normalized.startsWith("/") || normalized.split("/").includes("..")) {
      throw new Error(`Invalid storage key: "${key}"`);
    }
    return path.join(this.root, normalized);
  }

  async put(key: string, body: string | Uint8Array): Promise<void> {
    await Bun.write(this.resolve(key), body, { createPath: true });
  }

  async putFile(key: string, sourcePath: string): Promise<void> {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(sourcePath, target);
  }

  async get(key: string): Promise<Uint8Array> {
    const file = Bun.file(this.resolve(key));
    if (!(await file.exists())) throw new Error(`Not found in storage: ${key}`);
    return file.bytes();
  }

  async getText(key: string): Promise<string> {
    return new TextDecoder().decode(await this.get(key));
  }

  async exists(key: string): Promise<boolean> {
    return Bun.file(this.resolve(key)).exists();
  }

  async list(prefix: string): Promise<string[]> {
    const dir = this.resolve(prefix);
    try {
      if (!(await stat(dir)).isDirectory()) return [];
    } catch {
      return [];
    }
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path.relative(this.root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"),
      )
      .sort();
  }

  async removePrefix(prefix: string): Promise<void> {
    await rm(this.resolve(prefix), { recursive: true, force: true });
  }

  async toLocalFile(key: string): Promise<string> {
    const filePath = this.resolve(key);
    if (!(await Bun.file(filePath).exists())) throw new Error(`Not found in storage: ${key}`);
    return filePath;
  }
}
