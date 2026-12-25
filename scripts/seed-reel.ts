// Put reels made with make-reel into the database, so the API and gallery show them:
//   bun run seed-reel <arxiv-id> [<arxiv-id> ...]
//
// Reads each paper's fetch/metadata.json and render/run.json from DATA_DIR, and
// its known issues from deploy/known-issues.json. Safe to run again: it updates
// the reel (e.g. new known issues) instead of adding a second one.
import path from "node:path";
import { z } from "zod";
import { closeDb, getDb, importReel, upsertPaper } from "@ps/db";
import { PaperMetadata, parseArxivId } from "@ps/shared";
import { createStorage, getJson, stageKey } from "@ps/storage";

const RenderRun = z.object({
  durationSeconds: z.number().positive(),
  sizeBytes: z.number().int().positive(),
  clip: z.string(),
});

const KnownIssues = z.record(
  z.string(),
  z.array(z.object({ quote: z.string().min(1), verdict: z.string().min(1), note: z.string().min(1) })),
);

const ids = process.argv.slice(2);
if (ids.length === 0) {
  console.error("Usage: bun run seed-reel <arxiv-id> [<arxiv-id> ...]");
  process.exit(1);
}

const storage = createStorage();
const knownIssuesFile = path.join(import.meta.dir, "../deploy/known-issues.json");
const knownIssues = KnownIssues.parse(await Bun.file(knownIssuesFile).json());

try {
  for (const input of ids) {
    const { id } = parseArxivId(input);
    const videoKey = stageKey(id, "render", "reel.mp4");
    const thumbnailKey = stageKey(id, "render", "thumbnail.jpg");
    for (const key of [videoKey, thumbnailKey]) {
      if (!(await storage.exists(key))) throw new Error(`${key} is missing: render ${id} first (bun run make-reel ${id})`);
    }
    const metadata = PaperMetadata.parse(await getJson(storage, stageKey(id, "fetch", "metadata.json")));
    const run = RenderRun.parse(await getJson(storage, stageKey(id, "render", "run.json")));
    const issues = knownIssues[id] ?? [];

    await upsertPaper(getDb(), metadata);
    const reel = await importReel(getDb(), {
      arxivId: id,
      videoKey,
      thumbnailKey,
      durationSeconds: run.durationSeconds,
      sizeBytes: run.sizeBytes,
      knownIssues: issues,
    });
    console.log(
      `[seed-reel] ${id}: reel ${reel.id} ${reel.created ? "added" : "updated"}, ` +
        `${issues.length} known issue(s), license ${metadata.license ?? "none"}, gameplay ${run.clip}`,
    );
  }
} catch (error) {
  console.error(`[seed-reel] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
