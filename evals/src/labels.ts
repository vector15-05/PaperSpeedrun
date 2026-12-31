import path from "node:path";
import { z } from "zod";
import { Script } from "@ps/shared";

// The eval set's two file types (Claude.md section 9a):
//   evals/scripts/<paper>.json  a script frozen at a point in time, with the model that wrote it
//   evals/labels/<paper>.json   that script split into claims, each with a proposed and a final label

export const EVALS_DIR = path.resolve(import.meta.dir, "..");
export const SCRIPTS_DIR = path.join(EVALS_DIR, "scripts");
export const LABELS_DIR = path.join(EVALS_DIR, "labels");

/** Old-style IDs contain a slash (hep-th/9711200); file names use an underscore, like .data does. */
export function fileStem(arxivId: string): string {
  return arxivId.replaceAll("/", "_");
}

export const LABELS = ["supported", "unsupported", "distorted"] as const;
export const Label = z.enum(LABELS);
export type Label = z.infer<typeof Label>;

export const FrozenScript = z.object({
  arxivId: z.string().min(1),
  /** When the script was copied into the eval set. */
  frozenAt: z.iso.datetime(),
  /** The model that wrote it and when, from script/run.json. */
  model: z.string().min(1),
  writtenAt: z.iso.datetime(),
  script: Script,
});
export type FrozenScript = z.infer<typeof FrozenScript>;

export const Proposal = z.object({
  /** Who proposed the label, e.g. "claude-opus-5-6". */
  by: z.string().min(1),
  label: Label,
  /** Verbatim passage from the paper, or null when the paper has nothing close (unsupported). */
  quote: z.string().min(1).nullable(),
  /** Where the quote is, e.g. "Section 4.2, Table 3". */
  where: z.string().min(1).nullable(),
  reasoning: z.string().min(1),
});
export type Proposal = z.infer<typeof Proposal>;

export const Decision = z.object({
  label: Label,
  /**
   * Who made the final call: "human" for a person (eval:review), otherwise the
   * model's ID. Model decisions are counted but reported as not checked by a person.
   */
  by: z.string().min(1),
  at: z.iso.datetime(),
  note: z.string().min(1).optional(),
});
export type Decision = z.infer<typeof Decision>;

export const Claim = z.object({
  /** "<segment>.<n>", e.g. "5.2" is the second claim in segment 5. */
  id: z.string().regex(/^\d+\.\d+$/),
  segment: z.number().int().nonnegative(),
  /** The exact words in the segment's narration this claim comes from. */
  span: z.string().min(1),
  /** The claim on its own, in plain words, so it can be checked by itself. */
  claim: z.string().min(1),
  proposal: Proposal,
  /** null until the claim has been decided. */
  decision: Decision.nullable(),
});
export type Claim = z.infer<typeof Claim>;

export const LabelFile = z.object({
  arxivId: z.string().min(1),
  claims: z.array(Claim).min(1),
});
export type LabelFile = z.infer<typeof LabelFile>;

/** Problems a label file has against its frozen script: bad segments, spans, ids or quotes. */
export function labelFileProblems(labels: LabelFile, frozen: FrozenScript): string[] {
  const problems: string[] = [];
  if (labels.arxivId !== frozen.arxivId) {
    problems.push(`arxivId ${labels.arxivId} doesn't match the frozen script's ${frozen.arxivId}`);
  }
  const seen = new Set<string>();
  for (const claim of labels.claims) {
    if (seen.has(claim.id)) problems.push(`claim ${claim.id}: duplicate id`);
    seen.add(claim.id);
    if (!claim.id.startsWith(`${claim.segment}.`)) {
      problems.push(`claim ${claim.id}: id should start with its segment number ${claim.segment}`);
    }
    const segment = frozen.script.segments[claim.segment];
    if (!segment) {
      problems.push(`claim ${claim.id}: the script has no segment ${claim.segment}`);
      continue;
    }
    if (!segment.text.includes(claim.span)) {
      problems.push(`claim ${claim.id}: span "${claim.span}" isn't in segment ${claim.segment}'s text`);
    }
    if (claim.proposal.label !== "unsupported" && claim.proposal.quote === null) {
      problems.push(`claim ${claim.id}: a ${claim.proposal.label} proposal needs a quote from the paper`);
    }
  }
  return problems;
}

/** The label that counts: the final decision. Undecided claims don't count yet. */
export function finalLabel(claim: Claim): Label | null {
  return claim.decision?.label ?? null;
}

export async function readFrozenScript(arxivId: string): Promise<FrozenScript> {
  const file = path.join(SCRIPTS_DIR, `${fileStem(arxivId)}.json`);
  return FrozenScript.parse(await Bun.file(file).json());
}

export async function readLabelFile(arxivId: string): Promise<LabelFile> {
  const file = path.join(LABELS_DIR, `${fileStem(arxivId)}.json`);
  return LabelFile.parse(await Bun.file(file).json());
}

export async function writeLabelFile(labels: LabelFile): Promise<void> {
  const file = path.join(LABELS_DIR, `${fileStem(labels.arxivId)}.json`);
  await Bun.write(file, JSON.stringify(LabelFile.parse(labels), null, 2) + "\n");
}

/** arXiv IDs of every label file, sorted. */
export async function labelledPapers(): Promise<string[]> {
  const ids: string[] = [];
  for await (const name of new Bun.Glob("*.json").scan(LABELS_DIR)) {
    const labels = LabelFile.parse(await Bun.file(path.join(LABELS_DIR, name)).json());
    ids.push(labels.arxivId);
  }
  return ids.sort();
}
