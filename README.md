# PaperSpeedrun

[![CI](https://github.com/vector15-05/PaperSpeedrun/actions/workflows/ci.yml/badge.svg)](https://github.com/vector15-05/PaperSpeedrun/actions/workflows/ci.yml)

Turns an arXiv paper into a 60–90 second vertical explainer reel: an LLM writes the narration from the PDF, a self-hosted TTS model voices it with word-level timings, and ffmpeg burns highlighted captions and the paper's own figures over gameplay footage.

**Live at [paperspeedrun.duckdns.org](https://paperspeedrun.duckdns.org):** browse the gallery, or paste an arXiv ID and watch the reel get made.

```bash
bun run make-reel 1706.03762    # arXiv ID or URL in, MP4 out, in about 2–5 minutes on a laptop
```

## Demo

<p align="center">
  <img src="docs/demo/reel-preview.gif" width="270" alt="Preview of the reel for Attention Is All You Need: title card, captions with the spoken word highlighted, and Figure 2 shown as a card">
</p>

<!-- Full reel with sound: drag .data/demo/reel-1706.03762-github.mp4 into this README in GitHub's web editor and paste the generated link here. -->

**[Attention Is All You Need](https://arxiv.org/abs/1706.03762)** (Vaswani et al., 2017), 81 s. Generated end to end by the pipeline, with no manual edits. Figures are reproduced under the paper's own notice: *"Provided proper attribution is provided, Google hereby grants permission to reproduce the tables and figures in this paper solely for use in journalistic or scholarly works."* Gameplay is my own recording.

**Known issues in this script** (found by hand, before the claim verifier exists):

- *"higher quality across translation and parsing"*: **distorted**. On constituency parsing the Transformer beat most earlier models, not all of them.
- *"laid the foundation for modern language models"*: **unsupported** by the paper. It may be true in hindsight, but the paper can't say it.

Catching errors like these automatically, and measuring how often it works, is what this project is about now (see [Accuracy](#accuracy-the-current-focus)).

## How it works

```mermaid
flowchart LR
    A[arXiv ID] --> F[fetch]
    F -->|metadata, PDF,<br/>figures as PNG| S[script]
    S -->|"script.json<br/>(6–12 segments)"| V[verify<br/><i>planned</i>]
    V --> T[tts]
    T -->|narration.wav +<br/>word timings| R[render]
    R --> M[reel.mp4 +<br/>thumbnail]

    G[(Gemini API)] -.-> S
    G -.-> V
    K[tts-service<br/>Python · Kokoro-82M] -.->|HTTP| T
    C[(gameplay clips)] -.-> R

    style V stroke-dasharray: 5 5
```

Each stage is a separate TypeScript worker that reads the previous stage's outputs and writes its own under `papers/{arxivId}/{stage}/`. Locally that's a folder; the keys already match an S3 layout, so moving to object storage changes only the storage package. Stages are idempotent: a stage writes only after it succeeds, so a rerun or a crash never leaves half an output behind.

| Stage | What it does | Notable details |
| --- | --- | --- |
| **fetch** | arXiv metadata, license, PDF and LaTeX source; extracts figures with their captions | Finds the main `.tex`, flattens `\input`s and numbers figures the way LaTeX does (tables and algorithms inside figure environments don't count), so `fig4` really is the paper's Figure 4. Multi-panel figures become one card. Respects arXiv's rate limits. |
| **script** | Gemini reads the PDF and writes the narration as JSON, with a figure ID per segment | Schema-constrained output with the real figure IDs as an enum. Drafts are checked for length, LaTeX leftovers, citations and phrases like "as you can see here", and failures go back to the model to fix. Logged retries with backoff on 503/429. |
| **verify** | *Planned:* check each claim against a quoted passage from the paper | See below. |
| **tts** | Kokoro-82M (self-hosted, CPU) voices each segment | Word-level timestamps come from the model itself; segments are joined sample-exactly so timings stay true; two-pass loudness normalisation to −14 LUFS. |
| **render** | ffmpeg composes the 1080×1920 reel | Random gameplay clip and start point, cropped and darkened; ASS captions in 2–4 word chunks with the spoken word highlighted; figure cards fade in with their segment; title and end cards; bitrate capped to stay under 50 MB. |

`make-reel` runs the stages in order, skips finished ones, starts the TTS service if it isn't running, and once a stage reruns, deletes the outputs built from its old version so a later failure can't leave a stale reel behind.

## The website

The same stages run behind the public site as queue workers. Visitors browse the gallery, or submit a paper and watch its job move through the stages.

![PaperSpeedrun architecture: Caddy in front of the Next.js web app and Express API on one EC2 instance, Postgres and Redis behind them, and the fetch, script, tts and render workers reading BullMQ queues and sharing the .data volume](docs/architecture.png)

<sub>Source: [docs/architecture.html](docs/architecture.html). To regenerate: `google-chrome --headless --force-device-scale-factor=2 --window-size=1640,1290 --screenshot=docs/architecture.png docs/architecture.html`</sub>

- **One queue per stage.** A job carries only its ID and the arXiv ID; each worker reads what it needs from Postgres and storage, then queues the next stage itself. A failed stage is retried with exponential backoff without redoing the stages before it, since stages are idempotent. Workers are separate containers, so a slow render never holds up a fetch.
- **Submissions.** The API parses the ID or link, returns the existing reel if there is one, joins the job already running for that paper if there is one, and otherwise creates a job. Limits: 3 new reels per IP per hour and 20 per day overall, which also caps Gemini spending. IPs are stored only as a salted hash.
- **Progress.** The job page polls the API and shows each stage's state, its retry count, and the error if a stage gives up.
- **Gallery.** Lists a reel only when the paper's license allows reusing its figures (Creative Commons BY, BY-SA, BY-NC, BY-NC-SA or CC0), or when the paper itself grants permission, as the Transformer paper does. Other reels aren't listed but can still be watched from their own link.

**Deployment.** Everything runs with Docker Compose on one AWS EC2 instance (`m7i-flex.large`, 2 vCPU, 8 GiB). Caddy is the only public entry point and gets its HTTPS certificate from Let's Encrypt automatically; the hostname is a free DuckDNS subdomain. Shell scripts in `deploy/` set up a fresh Ubuntu server, generate its secrets and pull updates.

| Layer | Hardening |
| --- | --- |
| Network | Only ports 80 and 443 are public (SSH from one IP); Postgres, Redis and the API listen on loopback or the Compose network |
| Caddy | HTTPS with HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, no `Server` header, no access log |
| Web app | Content Security Policy with a per-request nonce; fonts are self-hosted, so nothing loads from third parties |
| API | `helmet`, 120 requests per IP per minute on the JSON routes, 4 KB request bodies, file paths removed from public errors |
| Containers | Non-root users, `no-new-privileges`, all Linux capabilities dropped (Caddy keeps only the one for binding ports 80/443); secrets come from `.env` at runtime, never from the image |

## Accuracy: the current focus

The pipeline works end to end, but nothing yet checks the script's facts against the paper. It already gets things wrong. In the Mamba reel (2312.00752), the script says Mamba *"matches Transformers twice its size while reaching 5 times higher generation throughput"*. The paper's 5× throughput is against Transformers of **similar** size; only the quality matches Transformers twice its size.

The plan, in order:

1. **Eval set.** About 10 papers. Every claim in each script is labelled *supported*, *unsupported* or *distorted*, with the paper passage beside it. Labels are hand-checked.
2. **Claim verification stage.** Extract claims, find the supporting passage, reject mismatches and send them back to the model to rewrite. Measured on the eval set: the share of bad claims caught, and the share of good claims wrongly flagged.
3. **Scale run.** 30–50 papers; publish error rates before and after verification, plus cost and time per reel, failures included.

No accuracy numbers are reported here until they have been measured.

## Running it

**Requirements:** [Bun](https://bun.sh) 1.4+, [uv](https://docs.astral.sh/uv/), ffmpeg built with libass, ImageMagick 7 (`magick`), Poppler (`pdftoppm`), Ghostscript, and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
bun install
cp .env.example .env          # add GEMINI_API_KEY and GEMINI_MODEL
# put one or more gameplay clips (.mp4) in assets/gameplay/ (not included)

bun run make-reel 1706.03762                 # everything; finished stages are skipped
bun run make-reel 1706.03762 --from render   # same audio, new gameplay
bun run make-reel 1706.03762 --force         # redo every stage
```

The reel lands in `.data/papers/1706.03762/render/reel.mp4`. The first run downloads the Kokoro model (about 330 MB). Each stage can also run on its own: `bun run stage:fetch|stage:script|stage:tts|stage:render <id>`.

**The whole site locally.** With Docker, `docker compose up -d --build` starts everything on <http://localhost>: Postgres, Redis, the TTS service, the four stage workers, the API, the web app and Caddy. Without `SITE_ADDRESS` in `.env`, Caddy serves plain HTTP. Reels made with `make-reel` can be listed with `docker compose run --rm worker seed-reel <id>`.

**Tests:** `bun run typecheck`, `bun test` (128 tests), and `cd services/tts-service && uv run pytest` (4 tests). CI runs all three on every push and pull request.

## Repository layout

```
apps/web          Next.js site: gallery, submit form, reel and job pages
apps/api          Express API: jobs, gallery, reel files, rate limits
workers/fetch     arXiv API, e-print unpacking, LaTeX figure extraction
workers/script    Gemini prompt, schema, draft checks, retries
workers/tts       TTS client, audio joining, loudness normalisation
workers/render    captions (ASS), cards (ImageMagick), ffmpeg graph
workers/runner    queue worker: runs one stage per job, queues the next
scripts/          make-reel (stages in order, no queue), seed-reel
services/tts-service   Python FastAPI server around Kokoro-82M
packages/db       Drizzle schema, migrations and queries (Postgres)
packages/queue    BullMQ queues, stage order, retry policy
packages/shared   zod schemas and config shared by every stage
packages/storage  storage interface (local disk now, S3 later)
compose.yaml      every service, with container hardening
deploy/           Caddyfile and server setup, secrets and update scripts
evals/            eval set: frozen scripts, claim labels, review and report tools
docs/             architecture diagram (PNG and its HTML source)
assets/fonts      Montserrat (SIL Open Font License)
```

## Roadmap

1. ✅ Local pipeline: `make-reel` produces finished reels
2. ✅ README, demo and CI (this page)
3. Hand-labelled eval set
4. Claim verification stage, measured on the eval set
5. Scale run on 30–50 papers with published error rates, cost and time
6. ✅ Docker, then a public gallery of rights-cleared reels and a rate-limited submit form on one VM ([live](https://paperspeedrun.duckdns.org))

After that: managed AWS services and CD, Terraform, Kubernetes with queue-driven autoscaling (KEDA), and observability.

## Credits and rights

Papers belong to their authors and are used under their arXiv licenses; every reel credits the paper on its title and end cards. Reels are listed in the public gallery only when the paper's license (or the authors' own notice, as above) allows its figures to be reused. Minecraft gameplay is my own recording, with the game audio removed. Montserrat (reels) and Crimson Pro and Atkinson Hyperlegible (website) are used under the SIL Open Font License. PaperSpeedrun is not affiliated with arXiv or Mojang. Scripts are generated by an AI model and can be wrong.
