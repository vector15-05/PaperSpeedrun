import { z } from "zod";

// tts/timings.json: when each segment and word is spoken in narration.wav (seconds).

export const TimedWord = z.object({
  text: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
});

export const SegmentTiming = z.object({
  id: z.number().int().nonnegative(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  words: z.array(TimedWord),
});

export const Timings = z.object({
  durationSeconds: z.number().positive(),
  segments: z.array(SegmentTiming),
});

export type TimedWord = z.infer<typeof TimedWord>;
export type SegmentTiming = z.infer<typeof SegmentTiming>;
export type Timings = z.infer<typeof Timings>;
