// Review proposed labels one claim at a time and make the final call:
//   bun run eval:review <arxiv-id>          undecided claims only
//   bun run eval:review <arxiv-id> --all    every claim, e.g. to change a decision
// Keys: a accept the proposal, s/u/d decide supported/unsupported/distorted,
// n add a note to the decision, b or ← back, k or → skip, q quit.
// Every change is saved straight away, so quitting halfway loses nothing.
import { createInterface } from "node:readline/promises";
import { parseArxivId } from "@ps/shared";
import {
  labelFileProblems,
  readFrozenScript,
  readLabelFile,
  writeLabelFile,
  type Claim,
  type Label,
} from "./labels.ts";
import { findQuote, loadPaperText, type PaperText } from "./paper-text.ts";

const args = process.argv.slice(2);
const all = args.includes("--all");
const idArg = args.find((a) => !a.startsWith("--"));
if (!idArg || !process.stdin.isTTY) {
  console.error("Usage (in a terminal): bun run eval:review <arxiv-id> [--all]");
  process.exit(1);
}
const arxivId = parseArxivId(idArg).id;

const labels = await readLabelFile(arxivId);
const frozen = await readFrozenScript(arxivId);
const problems = labelFileProblems(labels, frozen);
if (problems.length > 0) {
  console.error(`Fix the label file first (bun run eval:check ${arxivId}):\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
const paper = await loadPaperText(arxivId);

const queue = labels.claims.filter((c) => all || c.decision === null);
if (queue.length === 0) {
  console.log(`${arxivId}: every claim is decided. Use --all to go through them again.`);
  process.exit(0);
}

const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;
const color: Record<Label, (s: string) => string> = {
  supported: (s) => `\x1b[32m${s}\x1b[0m`,
  unsupported: (s) => `\x1b[33m${s}\x1b[0m`,
  distorted: (s) => `\x1b[31m${s}\x1b[0m`,
};
const LABEL_KEYS: Record<string, Label> = { s: "supported", u: "unsupported", d: "distorted" };

function quoteStatus(quote: string, text: PaperText | null): string {
  if (text === null) return dim("(paper PDF not available, quote not checked)");
  const match = findQuote(text, quote);
  return match.found ? color.supported(`✓ found on page ${match.page}`) : color.distorted(`✗ ${match.reason}`);
}

function render(claim: Claim, index: number, message: string): void {
  const segment = frozen.script.segments[claim.segment]!;
  const decided = labels.claims.filter((c) => c.decision !== null).length;
  const narration = segment.text.replace(claim.span, bold(`\x1b[4m${claim.span}\x1b[24m`));
  const p = claim.proposal;
  const out = [
    dim(`${arxivId} · ${frozen.script.title} · ${index + 1} of ${queue.length} here · ${decided}/${labels.claims.length} decided`),
    "",
    bold(`Segment ${segment.id}`) + dim(segment.figure ? ` [${segment.figure}]` : ""),
    `  ${narration}`,
    "",
    bold(`Claim ${claim.id}`),
    `  ${claim.claim}`,
    "",
    `${bold("Proposed:")} ${color[p.label](p.label.toUpperCase())} ${dim(`by ${p.by}`)}`,
    ...(p.quote ? [`  “${p.quote}”`, `  ${dim("—")} ${p.where ?? "location not given"}  ${quoteStatus(p.quote, paper)}`] : ["  (no passage: the paper doesn't say this)"]),
    `  ${dim("Why:")} ${p.reasoning}`,
    "",
    claim.decision
      ? `${bold("Your call:")} ${color[claim.decision.label](claim.decision.label.toUpperCase())}${claim.decision.note ? `  ${dim("note:")} ${claim.decision.note}` : ""}`
      : `${bold("Your call:")} ${dim("not decided")}`,
    "",
    dim("[a] accept proposal  [s] supported  [u] unsupported  [d] distorted  [n] note  [b/←] back  [k/→] skip  [q] quit"),
    message ? `\n${message}` : "",
  ];
  process.stdout.write("\x1b[2J\x1b[H" + out.join("\n") + "\n");
}

function readKey(): Promise<string> {
  return new Promise((resolve) => process.stdin.once("data", (data) => resolve(data.toString())));
}

async function askLine(question: string): Promise<string> {
  process.stdin.setRawMode(false);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(question);
  rl.close();
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return answer.trim();
}

async function decide(claim: Claim, label: Label): Promise<void> {
  const note = claim.decision?.note;
  claim.decision = { label, by: "human", at: new Date().toISOString(), ...(note ? { note } : {}) };
  await writeLabelFile(labels);
}

process.stdin.setRawMode(true);
process.stdin.resume();
let index = 0;
let message = "";
while (index >= 0 && index < queue.length) {
  const claim = queue[index]!;
  render(claim, index, message);
  message = "";
  const key = await readKey();
  if (key === "q" || key === "\u0003") break;
  if (key === "a") {
    await decide(claim, claim.proposal.label);
    index++;
  } else if (key in LABEL_KEYS) {
    await decide(claim, LABEL_KEYS[key]!);
    index++;
  } else if (key === "n") {
    if (!claim.decision) {
      message = "Decide a label first, then add a note.";
      continue;
    }
    const note = await askLine("Note (empty removes it): ");
    const { note: _old, ...rest } = claim.decision;
    claim.decision = note ? { ...rest, note } : rest;
    await writeLabelFile(labels);
  } else if (key === "b" || key === "\x1b[D") {
    index = Math.max(0, index - 1);
  } else if (key === "k" || key === "\x1b[C") {
    index++;
  }
}
process.stdin.setRawMode(false);
const decided = labels.claims.filter((c) => c.decision !== null).length;
console.log(`\n${arxivId}: ${decided} of ${labels.claims.length} claims decided. Saved to evals/labels/.`);
process.exit(0);
