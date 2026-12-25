import { getDb, upsertPaper } from "@ps/db";
import { PaperNotFoundError, runFetch, TooLargeError } from "@ps/fetch-worker";
import { UnrecoverableError, type Stage } from "@ps/queue";
import { runRender } from "@ps/render-worker";
import { runScript } from "@ps/script-worker";
import { InvalidArxivIdError, PaperMetadata, parseArxivId } from "@ps/shared";
import { createStorage, getJson, stageKey } from "@ps/storage";
import { runTts } from "@ps/tts-worker";
import type { ReelInfo } from "./pipeline.ts";

// The real stage functions, as the queue workers call them.

const storage = createStorage();

export async function runStage(stage: Stage, input: string): Promise<ReelInfo | void> {
  try {
    const { id } = parseArxivId(input);
    switch (stage) {
      case "fetch": {
        await runFetch(id, storage);
        const metadata = PaperMetadata.parse(await getJson(storage, stageKey(id, "fetch", "metadata.json")));
        await upsertPaper(getDb(), metadata);
        return;
      }
      case "script":
        await runScript(id, storage);
        return;
      case "tts":
        await runTts(id, storage);
        return;
      case "render": {
        const result = await runRender(id, storage);
        return {
          arxivId: id,
          videoKey: stageKey(id, "render", "reel.mp4"),
          thumbnailKey: stageKey(id, "render", "thumbnail.jpg"),
          durationSeconds: result.durationSeconds,
          sizeBytes: result.sizeBytes,
        };
      }
    }
  } catch (error) {
    // Retrying can't fix a bad ID, a paper that doesn't exist or one too large to
    // download: fail the job straight away. (A rejected script can be fixed by
    // retrying: Gemini writes a new draft on the next attempt.)
    if (
      error instanceof InvalidArxivIdError ||
      error instanceof PaperNotFoundError ||
      error instanceof TooLargeError
    ) {
      throw new UnrecoverableError(error.message);
    }
    throw error;
  }
}
