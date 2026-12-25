import type { Job, Reel, ReelWithPaper } from "@ps/db";
import type { JobJson, JobStatus, ReelJson } from "./types.ts";

// What the API sends back, and which reels the public gallery may list.

/**
 * Licenses that allow showing a paper's figures in a reel (an adaptation):
 * Creative Commons BY, BY-SA, BY-NC, BY-NC-SA and CC0. Not "no derivatives"
 * (ND), and not arXiv's own non-exclusive license (Claude.md section 8).
 * Written so the same pattern works in JavaScript and in Postgres (`~`).
 */
export const GALLERY_LICENSE_PATTERN =
  "creativecommons\\.org/(licenses/(by|by-sa|by-nc|by-nc-sa)/|publicdomain/zero/)";
const galleryLicense = new RegExp(GALLERY_LICENSE_PATTERN);

export function inGallery(license: string | null, arxivId: string, extraIds: string[]): boolean {
  return extraIds.includes(arxivId) || (license !== null && galleryLicense.test(license));
}

export function reelJson(reel: ReelWithPaper, mediaBaseUrl: string, extraIds: string[]): ReelJson {
  return {
    id: reel.id,
    arxivId: reel.arxivId,
    title: reel.paper.title,
    authors: reel.paper.authors,
    license: reel.paper.license,
    absUrl: `https://arxiv.org/abs/${reel.arxivId}`,
    videoUrl: `${mediaBaseUrl}/${reel.videoKey}`,
    thumbnailUrl: `${mediaBaseUrl}/${reel.thumbnailKey}`,
    durationSeconds: Math.round(reel.durationSeconds * 100) / 100,
    createdAt: reel.createdAt.toISOString(),
    inGallery: inGallery(reel.paper.license, reel.arxivId, extraIds),
    knownIssues: reel.knownIssues,
  };
}

/**
 * A stage's error as the public may see it: file paths removed (they reveal the
 * server's layout) and the length capped.
 */
export function publicError(error: string | null): string | null {
  if (!error) return null;
  // A path is two or more /segments not inside a URL (not after ":", "/" or a letter).
  const redacted = error.replace(/(?<![\w:/.])(?:\/[\w.@+-]+){2,}\/?/g, "<path>");
  return redacted.length > 500 ? `${redacted.slice(0, 500)}…` : redacted;
}

export function jobJson(job: Job, reel?: Pick<Reel, "id">): JobJson {
  return {
    id: job.id,
    arxivId: job.arxivId,
    // Fails to compile if the database gains a status the API types don't know.
    status: job.status satisfies JobStatus,
    currentStage: job.currentStage,
    attempts: job.attempts,
    error: publicError(job.error),
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    finishedAt: job.finishedAt?.toISOString() ?? null,
    reelId: reel?.id ?? null,
  };
}
