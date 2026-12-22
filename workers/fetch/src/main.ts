// Run only the fetch stage: bun run stage:fetch <arxiv-id-or-url>
import { runFetch } from "./fetch.ts";

const input = process.argv[2];
if (!input) {
  console.error("Usage: bun run stage:fetch <arxiv-id-or-url>");
  process.exit(1);
}

const result = await runFetch(input);
console.log(
  `[fetch] done: ${result.arxivId}v${result.version}, ${result.figures} figures` +
    (result.hasLatex ? "" : " (PDF only)"),
);
for (const skipped of result.skipped) {
  console.log(`[fetch]   skipped ${skipped.id}${skipped.label ? ` (${skipped.label})` : ""}: ${skipped.reason}`);
}
