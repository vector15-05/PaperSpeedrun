// Run only the render stage: bun run stage:render <arxiv-id-or-url>
import { runRender } from "./render.ts";

const input = process.argv[2];
if (!input) {
  console.error("Usage: bun run stage:render <arxiv-id-or-url>");
  process.exit(1);
}

try {
  const result = await runRender(input);
  console.log(
    `[render] done: ${result.durationSeconds} s, ${(result.sizeBytes / 1e6).toFixed(1)} MB, ` +
      `${result.figuresShown} figure(s), encoded in ${result.encodeSeconds} s`,
  );
} catch (error) {
  console.error(`[render] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
