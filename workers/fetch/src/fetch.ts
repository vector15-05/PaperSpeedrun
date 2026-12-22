import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  type Figure,
  type FigureManifest,
  formatArxivId,
  type PaperMetadata,
  parseArxivId,
  type SkippedFigure,
} from "@ps/shared";
import { createStorage, putJson, stageKey, type Storage } from "@ps/storage";
import { downloadEprint, downloadPdf, fetchLicense, fetchMetadata } from "./arxiv-api.ts";
import { composeFigure, rasterize } from "./images.ts";
import { extractFigures, findMainTex, flattenTex, graphicsPaths, resolveGraphic } from "./latex.ts";
import { unpackEprint } from "./source.ts";

const MAX_FIGURES = 30;
const MAX_PANELS = 6;
const MAX_TEX_FILE_BYTES = 5 * 1024 * 1024;

export interface FetchResult {
  arxivId: string;
  version: number;
  hasLatex: boolean;
  figures: number;
  skipped: SkippedFigure[];
}

const log = (message: string) => console.log(`[fetch] ${message}`);

/**
 * The fetch stage. Writes, under papers/{arxivId}/fetch/:
 *   metadata.json, paper.pdf, paper.tex (if LaTeX), figures.json, figures/figN.png
 */
export async function runFetch(input: string, storage: Storage = createStorage()): Promise<FetchResult> {
  const ref = parseArxivId(input);
  log(`looking up ${formatArxivId(ref)}`);
  const meta = await fetchMetadata(ref);
  const versioned = `${meta.arxivId}v${meta.version}`;
  log(`"${meta.title}" (${versioned})`);

  const license = await fetchLicense(meta.arxivId);
  log("downloading source");
  const source = await unpackEprint(await downloadEprint(versioned));
  const pdf = source.kind === "pdf" ? source.pdf : await downloadPdf(versioned);

  const prefix = stageKey(meta.arxivId, "fetch");
  const work = await mkdtemp(path.join(tmpdir(), "ps-fetch-"));
  try {
    let tex: string | null = null;
    let manifest: FigureManifest = { figures: [], skipped: [] };
    let images: { key: string; file: string }[] = [];

    if (source.kind === "latex") {
      const result = await processLatex(source.files, prefix, work);
      if (result) ({ tex, manifest, images } = result);
    }
    if (tex === null) log("no usable LaTeX source; keeping the PDF only (no figures)");

    const metadata: PaperMetadata = {
      ...meta,
      license,
      absUrl: `https://arxiv.org/abs/${versioned}`,
      pdfKey: `${prefix}paper.pdf`,
      texKey: tex === null ? null : `${prefix}paper.tex`,
    };

    // Replace the previous output only once everything above has succeeded.
    await storage.removePrefix(prefix);
    await storage.put(metadata.pdfKey, pdf);
    if (tex !== null && metadata.texKey) await storage.put(metadata.texKey, tex);
    for (const image of images) await storage.putFile(image.key, image.file);
    await putJson(storage, `${prefix}figures.json`, manifest);
    await putJson(storage, `${prefix}metadata.json`, metadata);

    return {
      arxivId: meta.arxivId,
      version: meta.version,
      hasLatex: tex !== null,
      figures: manifest.figures.length,
      skipped: manifest.skipped,
    };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function processLatex(files: Map<string, Blob>, prefix: string, work: string) {
  const texFiles = new Map<string, string>();
  for (const [name, blob] of files) {
    if (name.toLowerCase().endsWith(".tex") && blob.size <= MAX_TEX_FILE_BYTES) {
      texFiles.set(name, await blob.text());
    }
  }
  const main = findMainTex(texFiles, await files.get("00README.json")?.text());
  if (!main) return null;

  const tex = flattenTex(main, texFiles);
  const envs = extractFigures(tex);
  const searchPaths = graphicsPaths(tex);
  const mainDir = path.posix.dirname(main);
  const lookup = new Map([...files.keys()].map((name) => [name.toLowerCase(), name]));
  log(`main file ${main}, ${envs.length} figure environments`);

  const figures: Figure[] = [];
  const skipped: SkippedFigure[] = [];
  const images: { key: string; file: string }[] = [];

  for (const env of envs.slice(0, MAX_FIGURES)) {
    const id = `fig${env.number}`;
    const skip = (reason: string) => skipped.push({ id, label: env.label, reason });

    if (env.graphics.length === 0) {
      skip("no \\includegraphics (drawn in LaTeX, e.g. TikZ)");
      continue;
    }
    const sources = env.graphics
      .map((name) => resolveGraphic(name, mainDir, searchPaths, lookup))
      .filter((name): name is string => name !== null)
      .slice(0, MAX_PANELS);
    if (sources.length === 0) {
      skip(`image files not found: ${env.graphics.join(", ")}`);
      continue;
    }

    try {
      const panels: string[] = [];
      for (const [i, name] of sources.entries()) {
        const copy = path.join(work, `${id}-${i}${path.extname(name).toLowerCase()}`);
        await Bun.write(copy, files.get(name)!);
        panels.push(await rasterize(copy, path.join(work, `${id}-${i}-raster.png`)));
      }
      const output = path.join(work, `${id}.png`);
      const size = await composeFigure(panels, output);
      const key = `${prefix}figures/${id}.png`;
      figures.push({ id, label: env.label, caption: env.caption, key, ...size, sources });
      images.push({ key, file: output });
    } catch (error) {
      skip(`conversion failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return { tex, manifest: { figures, skipped }, images };
}
