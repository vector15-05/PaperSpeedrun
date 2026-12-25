import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgEnum, pgTable, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

// Claude.md section 7, data model. Files (PDFs, audio, MP4s) stay in storage;
// Postgres holds what the API and web app query: papers, jobs and reels.

/** Where a job is. One status per stage, so the job page can show progress. */
export const jobStatus = pgEnum("job_status", [
  "queued",
  "fetching",
  "scripting",
  "tts",
  "rendering",
  "done",
  "failed",
]);

export const papers = pgTable("papers", {
  arxivId: text("arxiv_id").primaryKey(),
  version: integer("version").notNull(),
  title: text("title").notNull(),
  authors: jsonb("authors").$type<string[]>().notNull(),
  abstract: text("abstract").notNull(),
  primaryCategory: text("primary_category"),
  /** License URL from arXiv; decides whether a reel may go in the public gallery. */
  license: text("license"),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    arxivId: text("arxiv_id").notNull(),
    status: jobStatus("status").notNull().default("queued"),
    /** The stage running now, or the one that failed. */
    currentStage: text("current_stage"),
    /** Attempts at the current stage (BullMQ retries count here). */
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    /** Salted hash of the submitter's IP, for the rate limit; never the raw IP. */
    submitterHash: text("submitter_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("jobs_arxiv_id_idx").on(table.arxivId),
    index("jobs_created_at_idx").on(table.createdAt),
    index("jobs_submitter_created_idx").on(table.submitterHash, table.createdAt),
    // At most one queued or running job per paper, so two submissions of the
    // same paper can't race and write to the same storage folder.
    uniqueIndex("jobs_one_active_per_paper")
      .on(table.arxivId)
      .where(sql`${table.status} not in ('done', 'failed')`),
  ],
);

/** One wrong or unsupported claim in a script, shown on the reel's page. */
export interface KnownIssue {
  /** The script's words, quoted. */
  quote: string;
  /** e.g. "distorted", "unsupported", "wrong" (Claude.md section 9a labels). */
  verdict: string;
  /** What the paper actually says. */
  note: string;
}

export const reels = pgTable(
  "reels",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id),
    arxivId: text("arxiv_id")
      .notNull()
      .references(() => papers.arxivId),
    /** Storage keys, e.g. papers/2312.00752/render/reel.mp4 */
    videoKey: text("video_key").notNull(),
    thumbnailKey: text("thumbnail_key").notNull(),
    durationSeconds: real("duration_seconds").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    /** Errors found in this reel's script (by hand for now; the verify stage later). */
    knownIssues: jsonb("known_issues").$type<KnownIssue[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("reels_arxiv_id_idx").on(table.arxivId), index("reels_created_at_idx").on(table.createdAt)],
);

export type Paper = typeof papers.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type Reel = typeof reels.$inferSelect;
export type JobStatus = (typeof jobStatus.enumValues)[number];
