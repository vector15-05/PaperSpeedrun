import { z } from "zod";

// The reel script format from Claude.md section 5.
// S-1: 6-12 segments. S-2: each segment may reference one figure by ID.

export const ScriptSegment = z.object({
  id: z.number().int().nonnegative(),
  text: z.string().trim().min(1),
  figure: z.string().min(1).nullable(),
});

export const Script = z
  .object({
    arxivId: z.string().min(1),
    title: z.string().trim().min(1),
    segments: z.array(ScriptSegment).min(6).max(12),
    targetSeconds: z.number().int().min(60).max(90),
  })
  .superRefine((script, ctx) => {
    script.segments.forEach((segment, index) => {
      if (segment.id !== index) {
        ctx.addIssue({
          code: "custom",
          path: ["segments", index, "id"],
          message: `Segment ids must run 0, 1, 2, ... in order; expected ${index}, got ${segment.id}`,
        });
      }
    });
  });

export type ScriptSegment = z.infer<typeof ScriptSegment>;
export type Script = z.infer<typeof Script>;
