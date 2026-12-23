import { readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { runCommand } from "@ps/shared";

// R-1: pick a random gameplay clip and start point.

const VIDEO_EXTENSIONS = new Set([".mp4", ".mkv", ".mov", ".webm"]);

/**
 * Optional sidecar next to a clip (minecraft.mp4 -> minecraft.json) for footage
 * someone else recorded; the credit goes on the end card. Own footage needs none.
 */
const ClipInfo = z.object({ credit: z.string().min(1) });

export interface ClipChoice {
  path: string;
  /** Where in the clip the reel starts, in seconds. */
  start: number;
  /** True when the clip is shorter than the reel and has to loop. */
  loop: boolean;
  credit: string | null;
}

export async function listClips(dir: string): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    names = [];
  }
  return names
    .filter((name) => VIDEO_EXTENSIONS.has(path.extname(name).toLowerCase()))
    .sort()
    .map((name) => path.resolve(dir, name));
}

export async function probeDuration(file: string): Promise<number> {
  const { stdout } = await runCommand([
    "ffprobe",
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    file,
  ]);
  const duration = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`Could not read the length of ${file}`);
  return duration;
}

async function readCredit(clip: string): Promise<string | null> {
  const sidecar = Bun.file(clip.replace(/\.[^.]+$/, ".json"));
  if (!(await sidecar.exists())) return null;
  const parsed = ClipInfo.safeParse(await sidecar.json());
  if (!parsed.success) throw new Error(`${sidecar.name} must look like {"credit": "Gameplay: ..."}`);
  return parsed.data.credit;
}

/** Random start so that `seconds` of footage fit; a clip that is too short loops. */
export function chooseStart(clipSeconds: number, seconds: number, random: () => number): { start: number; loop: boolean } {
  const room = clipSeconds - seconds;
  if (room <= 0) return { start: 0, loop: true };
  return { start: Math.round(random() * room * 100) / 100, loop: false };
}

export async function pickClip(dir: string, seconds: number, random = Math.random): Promise<ClipChoice> {
  const clips = await listClips(dir);
  if (!clips.length) {
    throw new Error(`No gameplay clips in ${dir}; add .mp4 files there (or set GAMEPLAY_DIR).`);
  }
  const clip = clips[Math.floor(random() * clips.length)]!;
  const { start, loop } = chooseStart(await probeDuration(clip), seconds, random);
  return { path: clip, start, loop, credit: await readCredit(clip) };
}
