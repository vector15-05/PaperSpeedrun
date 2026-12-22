import path from "node:path";

// F-5: turn figure files (PDF, EPS, PNG, JPG) into one PNG per figure.
// PDF -> pdftoppm, EPS -> Ghostscript, resize and multi-panel layout -> ImageMagick.

const DPI = "200";
const MAX_SIDE = 1600;
const PANEL_HEIGHT = 800;
const PANEL_GAP = "+24+24";
/** Rough shape of the figure card in the reel; multi-panel layouts aim for it. */
export const CARD_ASPECT = 16 / 9;

// Transparent figures get a white background (Claude.md section 5).
const FLATTEN = ["-background", "white", "-alpha", "remove", "-alpha", "off"];

async function run(cmd: string[]): Promise<void> {
  const proc = Bun.spawn(cmd, { stdout: "ignore", stderr: "pipe", timeout: 60_000 });
  const [code, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
  if (code !== 0) {
    const reason = proc.signalCode ? `killed (${proc.signalCode})` : `exit ${code}`;
    throw new Error(`${cmd[0]} failed, ${reason}: ${stderr.trim().slice(-300)}`);
  }
}

/** ImageMagick picks a decoder from file contents; name it explicitly for untrusted files. */
function decoder(file: string): string {
  const ext = path.extname(file).toLowerCase();
  const format = ext === ".jpg" || ext === ".jpeg" ? "jpeg" : "png";
  return `${format}:${file}[0]`;
}

/** A PNG or JPG ImageMagick can read: the input itself, or a rendering of a PDF/EPS. */
export async function rasterize(input: string, outputPng: string): Promise<string> {
  const ext = path.extname(input).toLowerCase();
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg") return input;
  if (ext === ".pdf") {
    const base = outputPng.replace(/\.png$/, "");
    await run(["pdftoppm", "-png", "-r", DPI, "-cropbox", "-singlefile", "-f", "1", "-l", "1", input, base]);
    return outputPng;
  }
  if (ext === ".eps" || ext === ".ps") {
    await run([
      "gs", "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-dEPSCrop",
      "-sDEVICE=png16m", `-r${DPI}`, `-sOutputFile=${outputPng}`, input,
    ]);
    return outputPng;
  }
  throw new Error(`unsupported image format "${ext || "none"}"`);
}

/** Combine one or more panels into a single PNG at `output`; returns its size. */
export async function composeFigure(
  panels: string[],
  output: string,
): Promise<{ width: number; height: number }> {
  const fit = ["-resize", `${MAX_SIDE}x${MAX_SIDE}>`];

  if (panels.length === 1) {
    await run(["magick", decoder(panels[0]!), ...FLATTEN, ...fit, `png:${output}`]);
  } else {
    const scaled: string[] = [];
    for (const [i, panel] of panels.entries()) {
      const out = output.replace(/\.png$/, `-panel${i}.png`);
      await run(["magick", decoder(panel), ...FLATTEN, "-resize", `x${PANEL_HEIGHT}`, `png:${out}`]);
      scaled.push(out);
    }
    const aspects = await Promise.all(
      scaled.map(async (file) => {
        const { width, height } = pngSize(await Bun.file(file).bytes());
        return width / height;
      }),
    );
    const grid = output.replace(/\.png$/, "-grid.png");
    await run([
      "magick", "montage", ...scaled.map((file) => `png:${file}`),
      "-tile", `${chooseColumns(aspects)}x`, "-geometry", PANEL_GAP,
      "-background", "white", `png:${grid}`,
    ]);
    await run(["magick", `png:${grid}`, ...fit, `png:${output}`]);
  }

  return pngSize(await Bun.file(output).bytes());
}

/**
 * How many columns to lay panels out in so they appear as large as possible on the
 * card: the layout's shape should match the card's, without many empty cells.
 * Panels are all scaled to the same height first. Ties go to fewer columns.
 */
export function chooseColumns(aspects: number[], target = CARD_ASPECT): number {
  const cell = Math.max(...aspects);
  const panelArea = aspects.reduce((sum, aspect) => sum + aspect, 0);
  let best = 1;
  let bestShare = 0;
  for (let cols = 1; cols <= aspects.length; cols++) {
    const rows = Math.ceil(aspects.length / cols);
    const layoutAspect = (cols * cell) / rows;
    const layoutShareOfCard = Math.min(layoutAspect / target, target / layoutAspect);
    const panelShareOfLayout = panelArea / (cols * rows * cell);
    const share = layoutShareOfCard * panelShareOfLayout;
    if (share > bestShare + 1e-9) {
      best = cols;
      bestShare = share;
    }
  }
  return best;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 24 || PNG_SIGNATURE.some((value, i) => bytes[i] !== value)) {
    throw new Error("not a PNG file");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
