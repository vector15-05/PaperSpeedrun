import { and, desc, eq, gte, inArray, lt, notInArray, or, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { jobs, papers, reels, type Job, type Paper, type Reel } from "./schema.ts";

// Reads for the API: the gallery, a reel, a job, and the counts the rate limit uses.

export type ReelWithPaper = Reel & { paper: Paper };

const reelColumns = { reel: reels, paper: papers };
const toReel = (row: { reel: Reel; paper: Paper }): ReelWithPaper => ({ ...row.reel, paper: row.paper });

export async function getReel(db: Db, id: string): Promise<ReelWithPaper | undefined> {
  const [row] = await db
    .select(reelColumns)
    .from(reels)
    .innerJoin(papers, eq(reels.arxivId, papers.arxivId))
    .where(eq(reels.id, id));
  return row && toReel(row);
}

/** The newest reel for a paper, if it has one. */
export async function latestReelForPaper(db: Db, arxivId: string): Promise<ReelWithPaper | undefined> {
  const [row] = await db
    .select(reelColumns)
    .from(reels)
    .innerJoin(papers, eq(reels.arxivId, papers.arxivId))
    .where(eq(reels.arxivId, arxivId))
    .orderBy(desc(reels.createdAt))
    .limit(1);
  return row && toReel(row);
}

/** Which reels to list: papers whose license matches the pattern, plus these IDs. */
export interface ReelFilter {
  /** A Postgres regular expression matched against the paper's license URL. */
  licensePattern: string;
  arxivIds: string[];
}

/** Newest first; `before` is the createdAt of the last reel on the previous page. */
export async function listReels(
  db: Db,
  { limit, before, filter }: { limit: number; before?: Date; filter?: ReelFilter },
): Promise<ReelWithPaper[]> {
  const rows = await db
    .select(reelColumns)
    .from(reels)
    .innerJoin(papers, eq(reels.arxivId, papers.arxivId))
    .where(
      and(
        before ? lt(reels.createdAt, before) : undefined,
        filter
          ? or(sql`${papers.license} ~ ${filter.licensePattern}`, inArray(reels.arxivId, filter.arxivIds))
          : undefined,
      ),
    )
    .orderBy(desc(reels.createdAt))
    .limit(limit);
  return rows.map(toReel);
}

/** A job that is still queued or running for this paper. */
export async function activeJobForPaper(db: Db, arxivId: string): Promise<Job | undefined> {
  return db.query.jobs.findFirst({
    where: and(eq(jobs.arxivId, arxivId), notInArray(jobs.status, ["done", "failed"])),
    orderBy: desc(jobs.createdAt),
  });
}

export async function reelForJob(db: Db, jobId: string): Promise<ReelWithPaper | undefined> {
  const [row] = await db
    .select(reelColumns)
    .from(reels)
    .innerJoin(papers, eq(reels.arxivId, papers.arxivId))
    .where(eq(reels.jobId, jobId));
  return row && toReel(row);
}

/** Jobs created since `since`, by one submitter or (without a hash) by everyone. */
export async function countJobsSince(db: Db, since: Date, submitterHash?: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(jobs)
    .where(and(gte(jobs.createdAt, since), submitterHash ? eq(jobs.submitterHash, submitterHash) : undefined));
  return row?.count ?? 0;
}

export async function pingDb(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}
