// Queue a paper from the command line:  bun run enqueue <arxiv-id-or-url>
// Stands in for POST /jobs until the API exists (Phase 2, step 3).
import { closeDb, createJob, getDb } from "@ps/db";
import { closeQueues, enqueue } from "@ps/queue";
import { parseArxivId } from "@ps/shared";

const input = process.argv[2];
if (!input) {
  console.error("Usage: bun run enqueue <arxiv-id-or-url>");
  process.exit(1);
}

try {
  const { id } = parseArxivId(input);
  const job = await createJob(getDb(), id);
  await enqueue("fetch", { jobId: job.id, arxivId: id });
  console.log(`[enqueue] job ${job.id} queued for ${id}`);
} catch (error) {
  console.error(`[enqueue] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await closeQueues();
  await closeDb();
}
