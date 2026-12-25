import { eq, sql } from "drizzle-orm";
import type { PaperMetadata } from "@ps/shared";
import type { Db } from "./client.ts";
import { jobs, papers, reels, type Job, type JobStatus } from "./schema.ts";

// The writes the pipeline makes as a job moves through the stages.

/**
 * Start a job for a paper. Returns undefined if the paper already has a queued
 * or running job (the jobs_one_active_per_paper index).
 */
export async function createJob(
  db: Db,
  arxivId: string,
  submitterHash: string | null = null,
): Promise<Job | undefined> {
  const [job] = await db.insert(jobs).values({ arxivId, submitterHash }).onConflictDoNothing().returning();
  return job;
}

export async function getJob(db: Db, id: string): Promise<Job | undefined> {
  return db.query.jobs.findFirst({ where: eq(jobs.id, id) });
}

/** A stage has started (or is being retried). */
export async function markStage(db: Db, id: string, status: JobStatus, stage: string, attempt: number): Promise<void> {
  await db
    .update(jobs)
    .set({ status, currentStage: stage, attempts: attempt, error: null, updatedAt: sql`now()` })
    .where(eq(jobs.id, id));
}

/** A stage failed for good: BullMQ has no retries left. */
export async function markFailed(db: Db, id: string, stage: string, error: string): Promise<void> {
  await db
    .update(jobs)
    .set({ status: "failed", currentStage: stage, error, updatedAt: sql`now()`, finishedAt: sql`now()` })
    .where(eq(jobs.id, id));
}

/** Insert or refresh a paper from the fetch stage's metadata. */
export async function upsertPaper(db: Db, paper: PaperMetadata): Promise<void> {
  const values = {
    arxivId: paper.arxivId,
    version: paper.version,
    title: paper.title,
    authors: paper.authors,
    abstract: paper.abstract,
    primaryCategory: paper.primaryCategory,
    license: paper.license,
    publishedAt: new Date(paper.published),
  };
  await db
    .insert(papers)
    .values(values)
    .onConflictDoUpdate({ target: papers.arxivId, set: { ...values, fetchedAt: sql`now()` } });
}

/** The render stage finished: record the reel and close the job, in one transaction. */
export async function finishJob(
  db: Db,
  id: string,
  reel: Omit<typeof reels.$inferInsert, "id" | "jobId" | "createdAt">,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(reels).values({ ...reel, jobId: id });
    await tx
      .update(jobs)
      .set({ status: "done", currentStage: null, error: null, updatedAt: sql`now()`, finishedAt: sql`now()` })
      .where(eq(jobs.id, id));
  });
}
