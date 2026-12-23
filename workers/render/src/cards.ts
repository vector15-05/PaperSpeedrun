import path from "node:path";
import { runCommand } from "@ps/shared";
import { CARD_PADDING, CARD_RADIUS, COLORS, FIGURE_AREA, PANEL_WIDTH } from "./layout.ts";

// Card images (transparent PNGs) that ffmpeg overlays on the gameplay: R-3 figure
// cards, R-4 title and end cards. Drawn with ImageMagick.

export interface Fonts {
  bold: string;
  regular: string;
}

export interface Card {
  file: string;
  width: number;
  height: number;
}

/** ImageMagick treats % (format escapes), \ and a leading @ (read a file) specially. */
export function magickText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/%/g, "%%").replace(/@/g, "\\@");
}

async function imageSize(file: string): Promise<{ width: number; height: number }> {
  const { stdout } = await runCommand(["magick", file, "-format", "%w %h", "info:"]);
  const [width, height] = stdout.trim().split(" ").map(Number);
  if (!width || !height) throw new Error(`Could not read the size of ${file}`);
  return { width, height };
}

/** Largest size that fits the figure area; small figures grow at most 2x. */
export function fitFigure(width: number, height: number): { width: number; height: number } {
  const maxWidth = FIGURE_AREA.maxWidth - 2 * CARD_PADDING;
  const maxHeight = FIGURE_AREA.bottom - FIGURE_AREA.top - 2 * CARD_PADDING;
  const scale = Math.min(maxWidth / width, maxHeight / height, 2);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const roundedMask = (width: number, height: number, radius: number) => [
  "(",
  "-size",
  `${width}x${height}`,
  "xc:black",
  "-fill",
  "white",
  "-draw",
  `roundrectangle 0,0,${width - 1},${height - 1},${radius},${radius}`,
  ")",
];

/** The figure on a white card with rounded corners. */
export async function figureCard(source: string, out: string, size: { width: number; height: number }): Promise<Card> {
  const fit = fitFigure(size.width, size.height);
  const width = fit.width + 2 * CARD_PADDING;
  const height = fit.height + 2 * CARD_PADDING;
  await runCommand([
    "magick",
    "(",
    source,
    "-background",
    "white",
    "-alpha",
    "remove",
    "-resize",
    `${fit.width}x${fit.height}!`,
    "-gravity",
    "center",
    "-extent",
    `${width}x${height}`,
    ")",
    ...roundedMask(width, height, CARD_RADIUS),
    "-alpha",
    "off",
    "-compose",
    "CopyOpacity",
    "-composite",
    `PNG32:${out}`,
  ]);
  return { file: out, width, height };
}

interface TextLine {
  text: string;
  font: string;
  pointSize: number;
  color: string;
}

const TEXT_WIDTH = PANEL_WIDTH - 100;
const LINE_GAP = 22;
const PANEL_PADDING = 48;

/** Lines of wrapped, centred text on a dark rounded panel. */
async function textPanel(lines: TextLine[], out: string): Promise<Card> {
  const textFile = out.replace(/\.png$/, "-text.png");
  const args = ["magick", "-background", "none", "-gravity", "center"];
  lines.forEach((line, i) => {
    if (i > 0) args.push("-size", `${TEXT_WIDTH}x${LINE_GAP}`, "xc:none");
    args.push(
      "(",
      "-font",
      line.font,
      "-pointsize",
      String(line.pointSize),
      "-fill",
      line.color,
      "-size",
      `${TEXT_WIDTH}x`,
      `caption:${magickText(line.text)}`,
      ")",
    );
  });
  args.push("-append", `PNG32:${textFile}`);
  await runCommand(args);

  const text = await imageSize(textFile);
  const width = PANEL_WIDTH;
  const height = text.height + 2 * PANEL_PADDING;
  await runCommand([
    "magick",
    "-size",
    `${width}x${height}`,
    "xc:none",
    "-fill",
    COLORS.panel,
    "-draw",
    `roundrectangle 0,0,${width - 1},${height - 1},36,36`,
    textFile,
    "-gravity",
    "center",
    "-composite",
    `PNG32:${out}`,
  ]);
  return { file: out, width, height };
}

/** Bigger text for shorter titles; long ones wrap onto more lines. */
export function titlePointSize(title: string): number {
  if (title.length <= 30) return 76;
  if (title.length <= 60) return 64;
  if (title.length <= 100) return 54;
  return 46;
}

/** R-4: paper title, first authors and arXiv ID. */
export function titleCard(
  info: { title: string; authors: string; arxivId: string },
  fonts: Fonts,
  dir: string,
): Promise<Card> {
  return textPanel(
    [
      { text: `arXiv ${info.arxivId}`, font: fonts.regular, pointSize: 36, color: COLORS.highlight },
      { text: info.title, font: fonts.bold, pointSize: titlePointSize(info.title), color: COLORS.text },
      { text: info.authors, font: fonts.regular, pointSize: 36, color: COLORS.muted },
    ],
    path.join(dir, "title.png"),
  );
}

/** R-4: where to read the paper, and credit for third-party gameplay. */
export function endCard(info: { arxivId: string; credit: string | null }, fonts: Fonts, dir: string): Promise<Card> {
  const url = `arxiv.org/abs/${info.arxivId}`;
  // Montserrat ExtraBold averages about 0.62 em per character; keep the URL on one line.
  const urlSize = Math.min(64, Math.floor(TEXT_WIDTH / (url.length * 0.62)));
  const lines: TextLine[] = [
    { text: "Read the paper", font: fonts.regular, pointSize: 44, color: COLORS.text },
    { text: url, font: fonts.bold, pointSize: urlSize, color: COLORS.highlight },
  ];
  if (info.credit) lines.push({ text: info.credit, font: fonts.regular, pointSize: 30, color: COLORS.muted });
  return textPanel(lines, path.join(dir, "end.png"));
}
