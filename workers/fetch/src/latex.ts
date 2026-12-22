import path from "node:path";

// Finds the main .tex file, inlines \input/\include, and pulls out figure
// environments with their images, caption and label. Pure functions: no I/O.

export interface FigureEnv {
  /** Position among all figure environments = the figure's number in the paper. */
  number: number;
  label: string | null;
  caption: string;
  /** \includegraphics arguments, as written. */
  graphics: string[];
}

/** Remove comments: everything from an unescaped % to the end of the line. */
export function stripComments(tex: string): string {
  return tex.replace(/(^|[^\\])%.*$/gm, "$1");
}

/** A clean relative path, or null if it is absolute or climbs out with "..". */
export function normalizePath(p: string): string | null {
  const clean = path.posix.normalize(p.replaceAll("\\", "/")).replace(/^(\.\/)+/, "");
  if (clean === "." || clean === ".." || clean.startsWith("../") || clean.startsWith("/")) {
    return null;
  }
  return clean;
}

const PREFERRED_MAIN = ["main.tex", "ms.tex", "paper.tex", "arxiv.tex"];

/** Pick the top-level .tex file: arXiv's 00README.json if present, else heuristics. */
export function findMainTex(tex: Map<string, string>, readmeJson?: string): string | null {
  const fromReadme = toplevelFromReadme(readmeJson);
  if (fromReadme && tex.has(fromReadme)) return fromReadme;

  const stripped = [...tex].map(([file, body]) => [file, stripComments(body)] as const);
  const withClass = stripped.filter(([, body]) => /\\document(class|style)/.test(body));
  const complete = withClass.filter(([, body]) => /\\begin\s*\{document\}/.test(body));
  const pool = complete.length > 0 ? complete : withClass;
  if (pool.length === 0) return null;

  const preferred = pool.find(([file]) =>
    PREFERRED_MAIN.includes(path.posix.basename(file).toLowerCase()),
  );
  if (preferred) return preferred[0];
  return pool.reduce((a, b) => (b[1].length > a[1].length ? b : a))[0];
}

function toplevelFromReadme(readmeJson?: string): string | null {
  if (!readmeJson) return null;
  try {
    const readme = JSON.parse(readmeJson) as { sources?: { filename?: string; usage?: string }[] };
    const top = readme.sources?.find((source) => source.usage === "toplevel")?.filename;
    return top ? normalizePath(top) : null;
  } catch {
    return null;
  }
}

const INPUT = /\\(?:input|include)(?:\s*\{([^{}]+)\}|\s+([^\s{}\\%]+))/g;
const MAX_INPUT_DEPTH = 10;

/** The main file with comments removed and every \input/\include inlined. */
export function flattenTex(mainFile: string, tex: Map<string, string>): string {
  // TeX resolves \input paths from the main file's directory, not the including file's.
  const baseDir = path.posix.dirname(mainFile);

  const expand = (file: string, depth: number, open: Set<string>): string => {
    const body = stripComments(tex.get(file) ?? "");
    if (depth >= MAX_INPUT_DEPTH) return body;
    return body.replace(INPUT, (whole, braced?: string, bare?: string) => {
      const found = resolveTexInput((braced ?? bare ?? "").trim(), baseDir, tex);
      if (!found || open.has(found)) return whole;
      return `\n${expand(found, depth + 1, new Set([...open, found]))}\n`;
    });
  };

  return expand(mainFile, 0, new Set([mainFile]));
}

function resolveTexInput(name: string, baseDir: string, tex: Map<string, string>): string | null {
  const joined = normalizePath(path.posix.join(baseDir, name));
  if (!joined) return null;
  for (const candidate of [joined, `${joined}.tex`]) {
    if (tex.has(candidate)) return candidate;
  }
  return null;
}

/** Folders listed in \graphicspath{{figs/}{images/}}. */
export function graphicsPaths(text: string): string[] {
  const match = text.match(/\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\s*\}/);
  if (!match?.[1]) return [];
  return [...match[1].matchAll(/\{([^{}]*)\}/g)]
    .map((group) => (group[1] ?? "").trim())
    .filter(Boolean);
}

const FIGURE_ENV = /\\begin\s*\{(figure\*?|wrapfigure|SCfigure)\}([\s\S]*?)\\end\s*\{\1\}/g;
const MINIPAGE = /\\begin\s*\{minipage\}[\s\S]*?\\end\s*\{minipage\}/g;
// Environments nested in a figure that number their own captions.
const SUBFIGURE = /\\begin\s*\{subfigure\}[\s\S]*?\\end\s*\{subfigure\}/g;
const OTHER_FLOATS = /\\begin\s*\{(table\*?|wraptable|algorithm\*?)\}[\s\S]*?\\end\s*\{\1\}/g;
/** \captionsetup{type=table} turns the captions after it into table captions. */
const NON_FIGURE_TYPE = /\\captionsetup\s*(?:\[[^\]]*\])?\s*\{[^{}]*\btype\s*=\s*(?!figure\b)\w/;

/**
 * Figures in document order, numbered the way LaTeX numbers them: by figure
 * captions, not by figure environments. Authors often use a figure environment
 * to hold a table or an algorithm, or put two captioned figures side by side.
 */
export function extractFigures(text: string): FigureEnv[] {
  const docStart = text.search(/\\begin\s*\{document\}/);
  const doc = docStart >= 0 ? text.slice(docStart) : text;

  const figures: Omit<FigureEnv, "number">[] = [];
  for (const match of doc.matchAll(FIGURE_ENV)) {
    figures.push(...figuresInEnvironment(match[2] ?? ""));
  }
  return figures.map((figure, index) => ({ number: index + 1, ...figure }));
}

interface Segment {
  captions: string[];
  label: string | null;
  graphics: string[];
  isOtherType: boolean;
}

function figuresInEnvironment(body: string): Omit<FigureEnv, "number">[] {
  // A \captionsetup inside a minipage applies only to that minipage, so each
  // minipage is its own segment, and the rest of the environment is another.
  const pieces = [...(body.match(MINIPAGE) ?? []), body.replace(MINIPAGE, "")];
  const segments = pieces.map(toSegment);

  const captioned = segments.filter((segment) => segment.captions.length > 0);
  if (captioned.length === 0) return [];

  const figure = (segment: Segment, graphics: string[]) => ({
    label: segment.label,
    caption: cleanCaption(segment.captions.at(-1) ?? ""),
    graphics,
  });

  // One caption for the whole environment: every image in it belongs to that figure.
  if (captioned.length === 1) {
    const graphics = segments.filter((segment) => !segment.isOtherType).flatMap((s) => s.graphics);
    return [figure(captioned[0]!, graphics)];
  }
  // Several captioned figures side by side: each keeps the images next to its caption.
  return captioned.map((segment) => figure(segment, segment.graphics));
}

function toSegment(text: string): Segment {
  const withoutFloats = text.replace(OTHER_FLOATS, "");
  const ownText = withoutFloats.replace(SUBFIGURE, "");
  const isOtherType = NON_FIGURE_TYPE.test(ownText);
  return {
    captions: isOtherType ? [] : [...commandArgs(ownText, "caption"), ...figureCaptionofs(ownText)],
    label: commandArgs(ownText, "label")[0]?.trim() || null,
    graphics: isOtherType ? [] : graphicsIn(withoutFloats),
    isOtherType,
  };
}

/** \captionof{figure}{...} gives a figure caption anywhere. */
function figureCaptionofs(text: string): string[] {
  const captions: string[] = [];
  for (const match of text.matchAll(/\\captionof\*?\s*\{figure\}\s*/g)) {
    let i = match.index + match[0].length;
    if (text[i] === "[") {
      const end = closingBracket(text, i);
      if (end < 0) continue;
      i = end + 1;
    }
    const group = readGroup(text, skipSpace(text, i));
    if (group !== null) captions.push(group);
  }
  return captions;
}

/** Image files named by \includegraphics, or the older \epsfbox, \epsfig and \psfig. */
function graphicsIn(text: string): string[] {
  const direct = ["includegraphics", "epsfbox", "epsffile"].flatMap((name) => commandArgs(text, name));
  const keyed = ["epsfig", "psfig"]
    .flatMap((name) => commandArgs(text, name))
    .map((args) => args.match(/(?:file|figure)\s*=\s*([^,\s}]+)/)?.[1]);
  return [...direct, ...keyed]
    .map((name) => name?.trim())
    .filter((name): name is string => Boolean(name));
}

function cleanCaption(caption: string): string {
  return caption
    .replace(/\\label\s*\{[^{}]*\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const GRAPHIC_EXTENSIONS = [".png", ".pdf", ".jpg", ".jpeg", ".eps", ".ps"];

/**
 * Find the file an \includegraphics argument points to, trying \graphicspath folders
 * and the extensions LaTeX would add. `files` maps lowercased paths to real paths.
 */
export function resolveGraphic(
  name: string,
  mainDir: string,
  searchPaths: string[],
  files: Map<string, string>,
): string | null {
  const clean = name.replace(/["{}]/g, "").trim();
  for (const base of ["", ...searchPaths]) {
    const joined = normalizePath(path.posix.join(mainDir, base, clean));
    if (!joined) continue;
    const hasExtension = GRAPHIC_EXTENSIONS.includes(path.posix.extname(joined).toLowerCase());
    const candidates = hasExtension ? [joined] : GRAPHIC_EXTENSIONS.map((ext) => joined + ext);
    for (const candidate of candidates) {
      const hit = files.get(candidate.toLowerCase());
      if (hit) return hit;
    }
  }
  return null;
}

/** The mandatory {argument} of every \name[...]{argument} in the text. */
export function commandArgs(text: string, name: string): string[] {
  const command = new RegExp(String.raw`\\${name}\*?(?![A-Za-z@])`, "g");
  const args: string[] = [];
  for (const match of text.matchAll(command)) {
    let i = skipSpace(text, match.index + match[0].length);
    while (text[i] === "[") {
      const end = closingBracket(text, i);
      if (end < 0) break;
      i = skipSpace(text, end + 1);
    }
    const group = readGroup(text, i);
    if (group !== null) args.push(group);
  }
  return args;
}

function skipSpace(text: string, i: number): number {
  while (i < text.length && /\s/.test(text[i]!)) i++;
  return i;
}

function closingBracket(text: string, start: number): number {
  let depth = 0;
  for (let i = start + 1; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") i++;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === "]" && depth === 0) return i;
  }
  return -1;
}

/** Contents of the balanced {...} group starting at `start`, or null. */
function readGroup(text: string, start: number): string | null {
  if (text[start] !== "{") return null;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") i++;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(start + 1, i);
  }
  return null;
}
