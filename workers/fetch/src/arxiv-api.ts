import { formatArxivId, type ArxivRef } from "@ps/shared";
import { XMLParser } from "fast-xml-parser";
import { arxivGet, arxivGetText } from "./http.ts";

// F-2 metadata comes from the arXiv API (Atom). The Atom feed has no license,
// so that one field comes from arXiv's OAI-PMH interface.

const API_URL = "https://export.arxiv.org/api/query";
const OAI_URL = "https://oaipmh.arxiv.org/oai";
const EXPORT_URL = "https://export.arxiv.org";

const MAX_EPRINT_BYTES = 100 * 1024 * 1024;
const MAX_PDF_BYTES = 50 * 1024 * 1024;

export class PaperNotFoundError extends Error {
  constructor(id: string) {
    super(`arXiv has no paper ${id}`);
    this.name = "PaperNotFoundError";
  }
}

export interface ApiMetadata {
  arxivId: string;
  version: number;
  title: string;
  authors: string[];
  abstract: string;
  categories: string[];
  primaryCategory: string | null;
  published: string;
  updated: string;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => ["entry", "author", "category"].includes(name),
});

const collapse = (text: unknown) => String(text ?? "").replace(/\s+/g, " ").trim();

export async function fetchMetadata(ref: ArxivRef): Promise<ApiMetadata> {
  const requested = formatArxivId(ref);
  const xml = await arxivGetText(
    `${API_URL}?id_list=${encodeURIComponent(requested)}&max_results=1`,
  );
  const entry = parser.parse(xml)?.feed?.entry?.[0];
  const idUrl = collapse(entry?.id);
  const idMatch = idUrl.match(/\/abs\/(.+)v(\d+)$/);
  if (!entry || !idMatch?.[1] || !idMatch[2]) throw new PaperNotFoundError(requested);

  return {
    arxivId: idMatch[1],
    version: Number(idMatch[2]),
    title: collapse(entry.title),
    authors: (entry.author ?? []).map((author: { name?: unknown }) => collapse(author.name)),
    abstract: collapse(entry.summary),
    categories: (entry.category ?? []).map((category: Record<string, string>) => category["@term"]),
    primaryCategory: entry["arxiv:primary_category"]?.["@term"] ?? null,
    published: collapse(entry.published),
    updated: collapse(entry.updated),
  };
}

/** The license URL, or null if arXiv doesn't list one (or OAI hasn't caught up yet). */
export async function fetchLicense(arxivId: string): Promise<string | null> {
  try {
    const xml = await arxivGetText(
      `${OAI_URL}?verb=GetRecord&metadataPrefix=arXiv&identifier=oai:arXiv.org:${arxivId}`,
    );
    return xml.match(/<license>\s*([^<]+?)\s*<\/license>/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** F-3: the paper's source files as arXiv serves them (usually a .tar.gz). */
export async function downloadEprint(versionedId: string): Promise<Uint8Array> {
  return (await arxivGet(`${EXPORT_URL}/e-print/${versionedId}`, MAX_EPRINT_BYTES)).bytes;
}

export async function downloadPdf(versionedId: string): Promise<Uint8Array> {
  const { bytes } = await arxivGet(`${EXPORT_URL}/pdf/${versionedId}`, MAX_PDF_BYTES);
  if (!isPdf(bytes)) throw new Error(`arXiv did not return a PDF for ${versionedId}`);
  return bytes;
}

export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length > 4 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
}
