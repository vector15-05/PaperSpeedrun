// Phase 0: the whole pipeline on this machine, one stage after another.
//
//   bun run make-reel <arxiv-id-or-url>                finish whatever is missing
//   bun run make-reel <arxiv-id-or-url> --from tts     redo tts and render
//   bun run make-reel <arxiv-id-or-url> --force        redo everything
//
// Finished stages are skipped, so after a failure the same command picks up
// where it stopped. Starts the TTS service if it isn't running.
import path from "node:path";
import { parseArgs } from "node:util";
import { runFetch } from "@ps/fetch-worker";
import { runRender } from "@ps/render-worker";
import { runScript } from "@ps/script-worker";
import { parseArxivId } from "@ps/shared";
import { createStorage, stageKey } from "@ps/storage";
import { runTts } from "@ps/tts-worker";
import { firstStageToRun, isStageName, STAGE_OUTPUTS, STAGES, stagesAfter, type StageName } from "./plan.ts";
import { ensureTtsService, type TtsService } from "./tts-service.ts";

const USAGE = `Usage: bun run make-reel <arxiv-id-or-url> [--from ${STAGES.join("|")}] [--force]`;
const log = (message: string) => console.log(`[make-reel] ${message}`);

function fail(message: string): never {
  console.error(`[make-reel] ${message}`);
  process.exit(1);
}

const { values, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: { from: { type: "string" }, force: { type: "boolean", default: false } },
    });
  } catch (error) {
    fail(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
  }
})();

const input = positionals[0];
if (!input || positionals.length > 1) fail(USAGE);
if (values.from !== undefined && !isStageName(values.from)) fail(`--from must be one of: ${STAGES.join(", ")}`);
const from: StageName | undefined = values.force ? "fetch" : (values.from as StageName | undefined);

let id: string;
try {
  id = parseArxivId(input).id;
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

const storage = createStorage();
const done = await Promise.all(
  STAGES.map(async (stage) => {
    const exists = await Promise.all(STAGE_OUTPUTS[stage].map((name) => storage.exists(stageKey(id, stage, name))));
    return exists.every(Boolean);
  }),
);
const start = firstStageToRun(done, from);
const toRun = STAGES.slice(start);

if (!toRun.length) {
  log(`${id} already has a reel; use --from <stage> or --force to make it again.`);
} else {
  if (start > 0) log(`skipping ${STAGES.slice(0, start).join(", ")} (already done)`);

  // Start Kokoro now so it loads while fetch and script run.
  let tts: TtsService | undefined;
  const stopTts = () => tts?.stop();
  process.on("SIGINT", () => {
    stopTts();
    process.exit(130);
  });

  const timings: [StageName, number][] = [];
  try {
    if (toRun.includes("tts")) {
      tts = await ensureTtsService(log);
      tts.ready.catch(() => {}); // awaited before the tts stage; don't crash before then
    }

    for (const stage of toRun) {
      log(`── ${stage} ──`);
      const started = performance.now();
      await runStage(stage, id, tts);
      // Later outputs were made from what this stage just replaced. Delete them
      // now, so a failure further on can't leave an old reel that looks finished.
      for (const later of stagesAfter(stage)) await storage.removePrefix(stageKey(id, later));
      timings.push([stage, (performance.now() - started) / 1000]);
    }
  } catch (error) {
    const stage = toRun[timings.length];
    stopTts();
    fail(
      `${stage} failed: ${error instanceof Error ? error.message : String(error)}\n` +
        `Fix it and run the same command again; finished stages are skipped.`,
    );
  }
  stopTts();

  log(`stage times: ${timings.map(([stage, seconds]) => `${stage} ${seconds.toFixed(0)} s`).join(", ")}`);
}

const reel = await storage.toLocalFile(stageKey(id, "render", "reel.mp4"));
const relative = path.relative(process.cwd(), reel);
log(`reel: ${relative.startsWith("..") ? reel : relative}`);

async function runStage(stage: StageName, id: string, tts: TtsService | undefined): Promise<void> {
  switch (stage) {
    case "fetch": {
      const result = await runFetch(id, storage);
      log(`${result.figures} figure(s)${result.hasLatex ? "" : " (PDF only, no figures)"}`);
      return;
    }
    case "script": {
      const { script, estimatedSeconds } = await runScript(id, storage);
      log(`"${script.title}": ${script.segments.length} segments, ~${estimatedSeconds} s`);
      return;
    }
    case "tts": {
      log("waiting for the TTS service...");
      await tts!.ready;
      const result = await runTts(id, storage);
      log(`${result.durationSeconds} s of narration, ${result.loudnessLufs} LUFS`);
      return;
    }
    case "render": {
      const result = await runRender(id, storage);
      log(
        `${result.durationSeconds} s, ${(result.sizeBytes / 1e6).toFixed(1)} MB, ` +
          `${result.figuresShown} figure card(s)`,
      );
      return;
    }
  }
}
