// Copy papers' current scripts into the eval set, so rerunning the pipeline can't
// change what was labelled:
//   bun run eval:freeze <arxiv-id> [<arxiv-id> ...]
// Refuses to replace a frozen script that already has labels; pass --force to
// replace one that doesn't.
import path from "node:path";
import { z } from "zod";
import { parseArxivId, Script } from "@ps/shared";
import { createStorage, getJson, stageKey } from "@ps/storage";
import { FrozenScript, fileStem, LABELS_DIR, SCRIPTS_DIR } from "./labels.ts";

const ScriptRun = z.object({ model: z.string().min(1), createdAt: z.iso.datetime() });

const args = process.argv.slice(2);
const force = args.includes("--force");
const ids = args.filter((a) => a !== "--force").map((a) => parseArxivId(a).id);
if (ids.length === 0) {
  console.error("Usage: bun run eval:freeze <arxiv-id> [<arxiv-id> ...] [--force]");
  process.exit(1);
}

const storage = createStorage();
let failed = false;
for (const arxivId of ids) {
  const target = path.join(SCRIPTS_DIR, `${fileStem(arxivId)}.json`);
  if (await Bun.file(path.join(LABELS_DIR, `${fileStem(arxivId)}.json`)).exists()) {
    console.error(`${arxivId}: already has labels; not replacing its frozen script`);
    failed = true;
    continue;
  }
  if (!force && (await Bun.file(target).exists())) {
    console.error(`${arxivId}: already frozen (use --force to replace it)`);
    failed = true;
    continue;
  }
  try {
    const script = Script.parse(await getJson(storage, stageKey(arxivId, "script", "script.json")));
    const run = ScriptRun.parse(await getJson(storage, stageKey(arxivId, "script", "run.json")));
    const frozen = FrozenScript.parse({
      arxivId,
      frozenAt: new Date().toISOString(),
      model: run.model,
      writtenAt: run.createdAt,
      script,
    });
    await Bun.write(target, JSON.stringify(frozen, null, 2) + "\n");
    console.log(`${arxivId}: frozen (${script.segments.length} segments, ${run.model})`);
  } catch (error) {
    console.error(`${arxivId}: ${error instanceof Error ? error.message : String(error)}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
