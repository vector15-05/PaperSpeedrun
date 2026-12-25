// Which stages make-reel runs. A stage reads what the stage before it saved, so
// once one stage runs, every stage after it runs too (its inputs changed).

export const STAGES = ["fetch", "script", "tts", "render"] as const;
export type StageName = (typeof STAGES)[number];

/** Files that show a stage has finished (stages write them only on success). */
export const STAGE_OUTPUTS: Record<StageName, string[]> = {
  fetch: ["metadata.json"],
  script: ["script.json"],
  tts: ["narration.wav", "timings.json"],
  render: ["reel.mp4"],
};

/**
 * Index of the first stage to run: the earliest unfinished stage, or `from` if
 * that comes earlier. STAGES.length means everything is already done.
 */
export function firstStageToRun(done: boolean[], from?: StageName): number {
  const firstMissing = done.findIndex((finished) => !finished);
  const missing = firstMissing === -1 ? STAGES.length : firstMissing;
  return from ? Math.min(missing, STAGES.indexOf(from)) : missing;
}

/**
 * Stages whose outputs are out of date once `stage` has run again: every stage
 * after it, since each was made from the outputs before it.
 */
export function stagesAfter(stage: StageName): StageName[] {
  return STAGES.slice(STAGES.indexOf(stage) + 1);
}

export function isStageName(value: string): value is StageName {
  return (STAGES as readonly string[]).includes(value);
}
