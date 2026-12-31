import { finalLabel, type LabelFile } from "./labels.ts";

// The numbers the eval set reports (Claude.md section 9a). Counts always come with
// the rates: about 10 papers is a small sample.

export interface Tally {
  claims: number;
  /** Claims with a final call; only these count in the rates. */
  decided: number;
  supported: number;
  unsupported: number;
  distorted: number;
  /** Decided claims whose decider wasn't the proposer: a real second look. */
  reviewed: number;
  /** Reviewed claims where the decider kept the proposed label. */
  proposalKept: number;
}

export function emptyTally(): Tally {
  return { claims: 0, decided: 0, supported: 0, unsupported: 0, distorted: 0, reviewed: 0, proposalKept: 0 };
}

export function tally(labels: LabelFile): Tally {
  const t = emptyTally();
  for (const claim of labels.claims) {
    t.claims++;
    const label = finalLabel(claim);
    if (label === null) continue;
    t.decided++;
    t[label]++;
    if (claim.decision!.by === claim.proposal.by) continue;
    t.reviewed++;
    if (label === claim.proposal.label) t.proposalKept++;
  }
  return t;
}

export function addTallies(a: Tally, b: Tally): Tally {
  return {
    claims: a.claims + b.claims,
    decided: a.decided + b.decided,
    supported: a.supported + b.supported,
    unsupported: a.unsupported + b.unsupported,
    distorted: a.distorted + b.distorted,
    reviewed: a.reviewed + b.reviewed,
    proposalKept: a.proposalKept + b.proposalKept,
  };
}

/** Unsupported plus distorted claims, out of all decided claims; null before any are decided. */
export function errorRate(t: Tally): number | null {
  return t.decided === 0 ? null : (t.unsupported + t.distorted) / t.decided;
}

/** "12% (3 of 25)", or "n/a" when nothing is decided yet. */
export function formatRate(part: number, whole: number): string {
  if (whole === 0) return "n/a";
  return `${Math.round((part / whole) * 100)}% (${part} of ${whole})`;
}
