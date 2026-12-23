import { copyFile, mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FigureManifest, loadConfig, PaperMetadata, parseArxivId, runCommand, Script, Timings } from "@ps/shared";
import { createStorage, getJson, putJson, stageKey, type Storage } from "@ps/storage";
import { buildAss } from "./captions.ts";
import { endCard, figureCard, titleCard, type Fonts } from "./cards.ts";
import { buildRenderArgs, thumbnailArgs, type Overlay } from "./ffmpeg.ts";
import { pickClip } from "./gameplay.ts";
import {
  END_SECONDS,
  FIGURE_AREA,
  HEIGHT,
  MAX_FILE_BYTES,
  TITLE_SECONDS,
  TITLE_TOP,
  WIDTH,
} from "./layout.ts";
import { authorsLine, figureSpans, plainTitle } from "./timeline.ts";

const FONT_FILES = { bold: "Montserrat-ExtraBold.ttf", regular: "Montserrat-SemiBold.ttf" };
/** The family name libass looks up in the fonts folder. */
const CAPTION_FONT = "Montserrat ExtraBold";
const ENCODE_TIMEOUT_MS = 20 * 60_000;
/** The upper end of the 60-90 s target (Claude.md section 5). */
const MAX_REEL_SECONDS = 90;

export interface RenderResult {
  durationSeconds: number;
  sizeBytes: number;
  figuresShown: number;
  clip: string;
  clipStart: number;
  encodeSeconds: number;
}

const log = (message: string) => console.log(`[render] ${message}`);

/**
 * The render stage. Reads fetch/, script/ and tts/ outputs and writes, under
 * papers/{arxivId}/render/: reel.mp4, thumbnail.jpg, captions.ass, run.json.
 */
export async function runRender(input: string, storage: Storage = createStorage()): Promise<RenderResult> {
  const { id } = parseArxivId(input);
  const key = (stage: "fetch" | "script" | "tts", name: string) => stageKey(id, stage, name);
  const needed = [key("fetch", "metadata.json"), key("script", "script.json"), key("tts", "timings.json")];
  for (const k of needed) {
    if (!(await storage.exists(k))) throw new Error(`Missing ${k}; run the earlier stages first.`);
  }

  const metadata = PaperMetadata.parse(await getJson(storage, key("fetch", "metadata.json")));
  const manifest = (await storage.exists(key("fetch", "figures.json")))
    ? FigureManifest.parse(await getJson(storage, key("fetch", "figures.json")))
    : { figures: [], skipped: [] };
  const script = Script.parse(await getJson(storage, key("script", "script.json")));
  const timings = Timings.parse(await getJson(storage, key("tts", "timings.json")));
  const narration = await storage.toLocalFile(key("tts", "narration.wav"));
  const { GAMEPLAY_DIR, FONTS_DIR } = loadConfig();

  const durationSeconds = Math.round((timings.durationSeconds + END_SECONDS) * 1000) / 1000;
  if (durationSeconds > MAX_REEL_SECONDS) {
    log(`warning: the reel will be ${durationSeconds} s, over ${MAX_REEL_SECONDS} s; rerun the script stage for a shorter script`);
  }
  const clip = await pickClip(GAMEPLAY_DIR, durationSeconds);
  log(`gameplay: ${path.basename(clip.path)} from ${clip.start.toFixed(1)} s${clip.loop ? " (looped)" : ""}`);

  const work = await mkdtemp(path.join(tmpdir(), "ps-render-"));
  try {
    // Fonts are copied next to the captions so ffmpeg sees a plain relative path.
    await mkdir(path.join(work, "fonts"));
    const fonts: Fonts = { bold: "", regular: "" };
    for (const [role, file] of Object.entries(FONT_FILES) as [keyof Fonts, string][]) {
      const source = path.resolve(FONTS_DIR, file);
      if (!(await Bun.file(source).exists())) throw new Error(`Missing font ${source}`);
      fonts[role] = path.join(work, "fonts", file);
      await copyFile(source, fonts[role]);
    }

    await Bun.write(path.join(work, "captions.ass"), buildAss(timings.segments, CAPTION_FONT));

    const overlays: Overlay[] = [];
    const centerX = (width: number) => Math.round((WIDTH - width) / 2);

    const title = await titleCard(
      { title: plainTitle(metadata.title), authors: authorsLine(metadata.authors), arxivId: metadata.arxivId },
      fonts,
      work,
    );
    overlays.push({ file: "title.png", x: centerX(title.width), y: TITLE_TOP, start: 0, end: TITLE_SECONDS });

    const figures = new Map(manifest.figures.map((figure) => [figure.id, figure]));
    const spans = figureSpans(script, timings, new Set(figures.keys()), TITLE_SECONDS);
    const cards = new Map<string, Awaited<ReturnType<typeof figureCard>>>();
    for (const span of spans) {
      let card = cards.get(span.figure);
      if (!card) {
        const figure = figures.get(span.figure)!;
        card = await figureCard(await storage.toLocalFile(figure.key), path.join(work, `${figure.id}.png`), figure);
        cards.set(span.figure, card);
      }
      const areaHeight = FIGURE_AREA.bottom - FIGURE_AREA.top;
      overlays.push({
        file: path.basename(card.file),
        x: centerX(card.width),
        y: FIGURE_AREA.top + Math.round((areaHeight - card.height) / 2),
        start: span.start,
        end: span.end,
      });
    }

    const end = await endCard({ arxivId: metadata.arxivId, credit: clip.credit }, fonts, work);
    overlays.push({
      file: "end.png",
      x: centerX(end.width),
      y: Math.round((HEIGHT - end.height) / 2),
      start: timings.durationSeconds,
      end: durationSeconds,
    });

    log(`encoding ${durationSeconds} s with ${spans.length} figure card(s)...`);
    const started = performance.now();
    const args = buildRenderArgs({
      clip,
      narration,
      captions: "captions.ass",
      fontsDir: "fonts",
      overlays,
      durationSeconds,
      output: "reel.mp4",
    });
    await runCommand(args, { cwd: work, timeoutMs: ENCODE_TIMEOUT_MS });
    const encodeSeconds = Math.round((performance.now() - started) / 100) / 10;

    const reel = path.join(work, "reel.mp4");
    const sizeBytes = (await stat(reel)).size;
    if (sizeBytes > MAX_FILE_BYTES) {
      throw new Error(`The reel is ${(sizeBytes / 1e6).toFixed(1)} MB, over the 50 MB limit.`);
    }
    await runCommand(thumbnailArgs(reel, TITLE_SECONDS / 2, "thumbnail.jpg"), { cwd: work });

    const result: RenderResult = {
      durationSeconds,
      sizeBytes,
      figuresShown: cards.size,
      clip: path.basename(clip.path),
      clipStart: clip.start,
      encodeSeconds,
    };

    const dir = stageKey(id, "render");
    await storage.removePrefix(dir);
    await storage.putFile(`${dir}reel.mp4`, reel);
    await storage.putFile(`${dir}thumbnail.jpg`, path.join(work, "thumbnail.jpg"));
    await storage.putFile(`${dir}captions.ass`, path.join(work, "captions.ass"));
    await putJson(storage, `${dir}run.json`, {
      ...result,
      clipLooped: clip.loop,
      credit: clip.credit,
      figureSpans: spans,
      createdAt: new Date().toISOString(),
    });
    return result;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
