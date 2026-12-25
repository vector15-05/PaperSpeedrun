import type { Job, Reel, ReelWithPaper } from "@ps/db";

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

export interface ReelJson {
  id: string;
  arxivId: string;
  title: string;
  authors: string[];
  license: string | null;
  absUrl: string;
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
  createdAt: string;
  /** Listed in the public gallery; otherwise only reachable from its job's page. */
  inGallery: boolean;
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
  };
}

export interface JobJson {
  id: string;
  arxivId: string;
  status: Job["status"];
  currentStage: string | null;
  attempts: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  /** Set once the job is done. */
  reelId: string | null;
}

export function jobJson(job: Job, reel?: Pick<Reel, "id">): JobJson {
  return {
    id: job.id,
    arxivId: job.arxivId,
    status: job.status,
    currentStage: job.currentStage,
    attempts: job.attempts,
    error: job.error,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    finishedAt: job.finishedAt?.toISOString() ?? null,
    reelId: reel?.id ?? null,
  };
}
