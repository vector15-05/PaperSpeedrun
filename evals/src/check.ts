// Check every label file against its frozen script and its paper:
//   bun run eval:check [<arxiv-id> ...]
// Fails on schema errors, spans that aren't in the narration, and quotes that
// aren't in the paper. Quotes are only checked when the paper's PDF is in DATA_DIR.
import { parseArxivId } from "@ps/shared";
import { labelFileProblems, labelledPapers, readFrozenScript, readLabelFile } from "./labels.ts";
import { findQuote, loadPaperText } from "./paper-text.ts";

const args = process.argv.slice(2).map((a) => parseArxivId(a).id);
const ids = args.length > 0 ? args : await labelledPapers();
if (ids.length === 0) {
  console.log("No label files yet.");
  process.exit(0);
}

let errors = 0;
for (const arxivId of ids) {
  const problems: string[] = [];
  const notes: string[] = [];
  try {
    const [labels, frozen] = await Promise.all([readLabelFile(arxivId), readFrozenScript(arxivId)]);
    problems.push(...labelFileProblems(labels, frozen));

    const covered = new Set(labels.claims.map((c) => c.segment));
    const bare = frozen.script.segments.filter((s) => !covered.has(s.id)).map((s) => s.id);
    if (bare.length > 0) notes.push(`segments with no claims: ${bare.join(", ")} (fine if they state no facts)`);

    const paper = await loadPaperText(arxivId);
    if (paper === null) {
      notes.push("paper PDF not in DATA_DIR; quotes not checked");
    } else {
      for (const claim of labels.claims) {
        if (claim.proposal.quote === null) continue;
        const match = findQuote(paper, claim.proposal.quote);
        if (!match.found) problems.push(`claim ${claim.id}: quote ${match.reason}: "${claim.proposal.quote.slice(0, 80)}"`);
      }
    }

    const decided = labels.claims.filter((c) => c.decision !== null).length;
    console.log(`${arxivId}: ${labels.claims.length} claims, ${decided} decided${problems.length ? `, ${problems.length} problem(s)` : ", OK"}`);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
    console.log(`${arxivId}: could not be read`);
  }
  for (const p of problems) console.log(`  ✗ ${p}`);
  for (const n of notes) console.log(`  · ${n}`);
  errors += problems.length;
}
process.exit(errors > 0 ? 1 : 0);
