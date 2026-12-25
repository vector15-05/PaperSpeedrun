// The API's response bodies. No imports, so the web app can use these types
// without pulling in the server's dependencies.

export type JobStatus = "queued" | "fetching" | "scripting" | "tts" | "rendering" | "done" | "failed";

/** One wrong or unsupported claim in a script, shown on the reel's page. */
export interface KnownIssue {
  /** The script's words, quoted. */
  quote: string;
  /** e.g. "distorted", "unsupported", "wrong". */
  verdict: string;
  /** What the paper actually says. */
  note: string;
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
  /** Listed in the public gallery; otherwise only reachable by link. */
  inGallery: boolean;
  knownIssues: KnownIssue[];
}

export interface JobJson {
  id: string;
  arxivId: string;
  status: JobStatus;
  /** The stage running now, or the one that failed. */
  currentStage: string | null;
  attempts: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  /** Set once the job is done. */
  reelId: string | null;
}

/** POST /jobs: the paper's reel if it has one, otherwise its job. */
export type SubmitResponse = { reel: ReelJson } | { job: JobJson };
export interface ReelListResponse {
  reels: ReelJson[];
  /** Pass as ?before= for the next page; null on the last page. */
  nextBefore: string | null;
}
export interface JobResponse {
  job: JobJson;
  reel: ReelJson | null;
}
export interface ErrorResponse {
  error: string;
}
