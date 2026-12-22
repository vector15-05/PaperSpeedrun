// Run only the TTS stage: bun run stage:tts <arxiv-id-or-url>
// Needs the TTS service running: bun run tts-service
import { runTts } from "./tts.ts";

const input = process.argv[2];
if (!input) {
  console.error("Usage: bun run stage:tts <arxiv-id-or-url>");
  process.exit(1);
}

try {
  const result = await runTts(input);
  console.log(
    `[tts] done: ${result.durationSeconds} s of narration (voice ${result.voice}, speed ${result.speed}), ` +
      `${result.wordsPerSecond} words/s, ${result.loudnessLufs} LUFS`,
  );
} catch (error) {
  console.error(`[tts] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
