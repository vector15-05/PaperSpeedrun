import { gunzipSync } from "node:zlib";
import { isPdf } from "./arxiv-api.ts";
import { normalizePath } from "./latex.ts";

// arXiv's e-print endpoint returns one of: a gzipped tar of the LaTeX source,
// a single gzipped .tex file, or the PDF itself when there is no source.

const MAX_UNPACKED_BYTES = 512 * 1024 * 1024;

export type PaperSource =
  | { kind: "latex"; files: Map<string, Blob> }
  | { kind: "pdf"; pdf: Uint8Array }
  | { kind: "unknown" };

export async function unpackEprint(bytes: Uint8Array): Promise<PaperSource> {
  if (isPdf(bytes)) return { kind: "pdf", pdf: bytes };

  let data = bytes;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    data = gunzipSync(bytes, { maxOutputLength: MAX_UNPACKED_BYTES });
  }
  if (isPdf(data)) return { kind: "pdf", pdf: data };

  if (isTar(data)) {
    // Read in memory only: nothing from the untrusted archive is written to disk
    // except the image files we pick out later, under names we choose.
    const entries = await new Bun.Archive(data).files();
    const files = new Map<string, Blob>();
    for (const [name, blob] of entries) {
      const clean = normalizePath(name);
      if (clean) files.set(clean, blob);
    }
    return { kind: "latex", files };
  }

  const text = new TextDecoder().decode(data.subarray(0, 64 * 1024));
  if (/\\document(class|style)|\\begin\s*\{document\}/.test(text)) {
    return { kind: "latex", files: new Map([["main.tex", new Blob([data])]]) };
  }
  return { kind: "unknown" };
}

function isTar(data: Uint8Array): boolean {
  return data.length > 262 && new TextDecoder().decode(data.subarray(257, 262)) === "ustar";
}
