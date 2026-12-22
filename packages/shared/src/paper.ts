import { z } from "zod";

// What the fetch stage hands to later stages: fetch/metadata.json and fetch/figures.json.

export const PaperMetadata = z.object({
  arxivId: z.string(),
  version: z.number().int().positive(),
  title: z.string(),
  authors: z.array(z.string()).min(1),
  abstract: z.string(),
  categories: z.array(z.string()),
  primaryCategory: z.string().nullable(),
  /** License URL from arXiv, e.g. http://creativecommons.org/licenses/by/4.0/; null if unknown. */
  license: z.string().nullable(),
  published: z.string(),
  updated: z.string(),
  absUrl: z.string(),
  /** Storage key of the paper's PDF (always present). */
  pdfKey: z.string(),
  /** Storage key of the flattened LaTeX source, or null when the paper has none. */
  texKey: z.string().nullable(),
});

export const Figure = z.object({
  /** "fig3" is the paper's Figure 3. */
  id: z.string(),
  label: z.string().nullable(),
  caption: z.string(),
  /** Storage key of the PNG. */
  key: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Files in the paper's source the image was made from (several for multi-panel figures). */
  sources: z.array(z.string()),
});

export const SkippedFigure = z.object({
  id: z.string(),
  label: z.string().nullable(),
  reason: z.string(),
});

export const FigureManifest = z.object({
  figures: z.array(Figure),
  skipped: z.array(SkippedFigure),
});

export type PaperMetadata = z.infer<typeof PaperMetadata>;
export type Figure = z.infer<typeof Figure>;
export type SkippedFigure = z.infer<typeof SkippedFigure>;
export type FigureManifest = z.infer<typeof FigureManifest>;
