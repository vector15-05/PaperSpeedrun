# Eval set

Labelled claims from PaperSpeedrun's scripts, used to measure how often a script states something the paper doesn't support. It's the baseline for the planned claim verification stage, and the yardstick for it: the verifier's labels will be scored against these.

Results: [RESULTS.md](RESULTS.md) (generated from the label files; it says who made the decisions).

## What gets labelled

Each script is frozen in [`scripts/`](scripts/) with the model that wrote it, so rerunning the pipeline can't change what was labelled. Its claims live in [`labels/`](labels/), one file per paper.

**Splitting a script into claims**

- One claim per fact that can be checked on its own. "Matches Transformers twice its size while being 5× faster" is two claims.
- Every claim is tied to the exact words in the narration it comes from (`span`), and restated on its own in plain words (`claim`).
- Background statements count too, and are checked against the paper like everything else: the question is always *does this paper say it?*, not *is it true?*
- Lines with no factual content (hooks, "look at this plot") aren't claims.

**Labels**

| Label | Meaning |
| --- | --- |
| supported | The paper says this. Plain-language simplification is fine if the meaning is kept. |
| unsupported | The paper doesn't say this, even if it may be true. |
| distorted | The paper says something close, but the script changes its meaning: a wrong comparison, number, scope or condition. |

**Evidence.** Every *supported* or *distorted* proposal quotes the passage it rests on, verbatim, with its section. `bun run eval:check` confirms each quote really is in the paper's PDF and reports its page, so a label can't rest on a made-up quote.

## Who decides

Each claim records a proposal (split, label, quote, reasoning) and a final decision, with who made each. The design is that an LLM proposes and a person decides, so the decision is a real second look.

**Current state: every decision so far was made by a model, `claude-opus-5-5`, not by hand.**

- Mamba (2312.00752): proposed by `claude-opus-5-6`, then re-checked against the paper and decided by `claude-opus-5-5`. Every proposal was kept; two decision notes add evidence the proposal missed.
- The other six papers: split, labelled and decided by `claude-opus-5-5` in one pass. The report doesn't count these as reviews.

Both are Claude models, a different family from the Gemini models that wrote the scripts, so they're less likely to share the writer's blind spots. They can still share each other's. RESULTS.md says how many decisions a model made, and the numbers are provisional until a person has gone through them with `bun run eval:review <id> --all`. That command records `by: "human"` and replaces the model's decision.

## The papers

About 10 papers, mixing fields, lengths, and papers with and without figures.

| Paper | Field | Script model | Why it's here |
| --- | --- | --- | --- |
| 2312.00752 Mamba | ML | gemini-3.6-flash | Has a known distorted claim (the 5× throughput comparison) |
| 1706.03762 Attention Is All You Need | ML | gemini-3.6-flash | Has two known issues |
| 1512.03385 ResNet | ML (vision) | gemini-3.8-flash | |
| 2305.18290 DPO | ML | gemini-3.8-flash | |
| 2404.19756 KAN | ML | gemini-3.8-flash | |
| 2612.35475 scikit-bayes | Statistics / software | gemini-3.8-flash | Software paper, not a model |
| 2612.40729 Financing Social Value | Economics | gemini-3.8-flash | Outside ML |
| 2304.06661 Deterministic epidemic models overestimate R0 | Biology (epidemiology) | gemini-3.8-flash | Outside ML; CC BY |
| 1602.03837 LIGO: Observation of Gravitational Waves | Physics (experimental) | gemini-3.8-flash | Big-collaboration results paper; no usable LaTeX, so no figures |
| hep-th/9711200 Maldacena, AdS/CFT | Physics (theory) | gemini-3.8-flash | Highly technical; plain TeX, so no figures |

The scripts were frozen as they were, so the set mixes two Gemini versions; the results table shows each script's model.

## Commands

```bash
bun run eval:freeze <arxiv-id>    # copy a paper's current script into scripts/
bun run eval:check                # validate label files, spans and quotes
bun run eval:review <arxiv-id>    # decide each claim, one at a time (--all to revisit)
bun run eval:report               # write RESULTS.md
```

Quotes are checked against the paper's PDF in `DATA_DIR` (`.data/` locally), which isn't in the repo; without it the check skips quotes and says so.

## Limits

- About 10 papers is a small sample: results always give counts with percentages.
- The labels are a model's, not yet checked by a person; there's no second rater yet to measure agreement.
- A decider sees the proposed label, which can anchor the decision. The rate at which proposals were kept on review is reported so this is visible.
- Splitting a script into claims is a judgement call, and the split affects the rate: the same script cut into more, smaller claims gives a different denominator.
