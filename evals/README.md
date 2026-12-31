# Eval set

Hand-labelled claims from PaperSpeedrun's scripts, used to measure how often a script states something the paper doesn't support. It's the baseline for the planned claim verification stage, and the yardstick for it: the verifier's labels will be scored against these.

Results: [RESULTS.md](RESULTS.md) (generated; only claims a person has decided are counted).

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

An LLM proposes each claim's split, label and quote to save time; a person makes the final call on every label, and the file records both. The proposals here come from Claude (`claude-opus-5-6`), a different model family from the Gemini model that wrote the scripts, so it's less likely to share the writer's blind spots. Only the person's decisions count in the results; how often the proposals were kept is reported alongside them.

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

Still to add: hep-th/9711200 (theoretical physics; plain TeX, so no figures), 1602.03837 (LIGO's first gravitational-wave detection), and a biology paper.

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
- One person labels; there's no second rater yet to measure agreement.
- The labeller sees the proposed label, which can anchor their decision. The rate at which proposals were kept is reported so this is visible.
