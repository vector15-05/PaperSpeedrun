import type { Content } from "@google/genai";
import {
  FigureManifest,
  loadConfig,
  PaperMetadata,
  parseArxivId,
  requireConfig,
  type Script,
} from "@ps/shared";
import { createStorage, getJson, putJson, stageKey, type Storage } from "@ps/storage";
import { addUsage, createClient, pdfPart, type Usage, withRetry } from "./gemini.ts";
import { buildUserPrompt, loadSystemPrompt, responseSchema } from "./prompt.ts";
import { checkDraft, estimateSeconds, WORDS_PER_SECOND_AT_1X, wordRange } from "./validate.ts";

/** S-3: the first try plus up to 2 retries. */
const MAX_ATTEMPTS = 3;

export class ScriptRejectedError extends Error {
  constructor(readonly problems: string[]) {
    super(`Gemini's script still failed validation after ${MAX_ATTEMPTS} attempts:\n- ${problems.join("\n- ")}`);
    this.name = "ScriptRejectedError";
  }
}

export interface ScriptResult {
  script: Script;
  attempts: number;
  estimatedSeconds: number;
  usage: Usage;
}

const log = (message: string) => console.log(`[script] ${message}`);

/**
 * The script stage. Reads the fetch stage's output and writes, under papers/{arxivId}/script/:
 *   script.json (the validated script) and run.json (model, attempts, token usage).
 */
export async function runScript(input: string, storage: Storage = createStorage()): Promise<ScriptResult> {
  const { id } = parseArxivId(input);
  const fetchDir = stageKey(id, "fetch");
  if (!(await storage.exists(`${fetchDir}metadata.json`))) {
    throw new Error(`No fetch output for ${id}; run the fetch stage first.`);
  }
  const paper = PaperMetadata.parse(await getJson(storage, `${fetchDir}metadata.json`));
  const { figures } = FigureManifest.parse(await getJson(storage, `${fetchDir}figures.json`));
  const figureIds = figures.map((figure) => figure.id);

  const model = requireConfig("GEMINI_MODEL");
  // Faster TTS fits more words into the same reel length.
  const wordsPerSecond = WORDS_PER_SECOND_AT_1X * loadConfig().TTS_SPEED;
  const ai = createClient();
  const pdf = await pdfPart(ai, await storage.get(paper.pdfKey));
  const config = {
    systemInstruction: await loadSystemPrompt(wordRange(wordsPerSecond)),
    responseMimeType: "application/json",
    responseJsonSchema: responseSchema(figureIds),
  };

  const contents: Content[] = [
    { role: "user", parts: [pdf.part, { text: buildUserPrompt(paper, figures) }] },
  ];
  let usage: Usage = { promptTokens: 0, outputTokens: 0, thinkingTokens: 0 };
  let problems: string[] = [];

  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      log(`asking ${model} (attempt ${attempt}/${MAX_ATTEMPTS})`);
      const started = performance.now();
      const response = await withRetry(
        (abortSignal) => ai.models.generateContent({ model, contents, config: { ...config, abortSignal } }),
        log,
      );
      log(`answered in ${((performance.now() - started) / 1000).toFixed(1)} s`);
      usage = addUsage(usage, response.usageMetadata);

      const raw = response.text ?? "";
      const checked = raw
        ? checkDraft(raw, paper.arxivId, figureIds, wordsPerSecond)
        : {
            ok: false as const,
            problems: [`Empty response (finish reason: ${response.candidates?.[0]?.finishReason ?? "unknown"}).`],
          };

      if (checked.ok) {
        const result: ScriptResult = {
          script: checked.script,
          attempts: attempt,
          estimatedSeconds: Math.round(estimateSeconds(checked.script, wordsPerSecond)),
          usage,
        };
        const scriptDir = stageKey(paper.arxivId, "script");
        await storage.removePrefix(scriptDir);
        await putJson(storage, `${scriptDir}script.json`, result.script);
        await putJson(storage, `${scriptDir}run.json`, {
          model,
          attempts: result.attempts,
          estimatedSeconds: result.estimatedSeconds,
          usage,
          createdAt: new Date().toISOString(),
        });
        return result;
      }

      problems = checked.problems;
      log(`rejected: ${problems.join(" | ")}`);
      // Retry in the same conversation, so Gemini fixes its draft rather than starting over.
      const answer = response.candidates?.[0]?.content;
      if (answer) contents.push(answer);
      contents.push({
        role: "user",
        parts: [
          {
            text:
              `Your script failed these checks:\n- ${problems.join("\n- ")}\n\n` +
              `Fix them and return the complete script as JSON again.`,
          },
        ],
      });
    }
  } finally {
    await pdf.cleanup();
  }

  throw new ScriptRejectedError(problems);
}
