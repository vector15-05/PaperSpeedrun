// Run only the script stage: bun run stage:script <arxiv-id-or-url>
import { runScript } from "./script.ts";

const input = process.argv[2];
if (!input) {
  console.error("Usage: bun run stage:script <arxiv-id-or-url>");
  process.exit(1);
}

let result: Awaited<ReturnType<typeof runScript>>;
try {
  result = await runScript(input);
} catch (error) {
  console.error(`[script] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const { script, attempts, estimatedSeconds, usage } = result;
console.log(
  `[script] done in ${attempts} attempt(s): "${script.title}", ${script.segments.length} segments, ` +
    `~${estimatedSeconds} s; tokens in ${usage.promptTokens}, out ${usage.outputTokens}, thinking ${usage.thinkingTokens}`,
);
for (const segment of script.segments) {
  console.log(`  ${String(segment.id).padStart(2)} ${(segment.figure ?? "").padEnd(6)} ${segment.text}`);
}
