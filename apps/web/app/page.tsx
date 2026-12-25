import Link from "next/link";
import type { ReactNode } from "react";
import { FilmIcon, MicIcon, PaperIcon, PenIcon } from "@/components/icons";
import { ReelCard } from "@/components/reel-card";
import { SubmitForm } from "@/components/submit-form";
import { listReels } from "@/lib/api";
import { formatDuration, shortAuthors } from "@/lib/format";

const STEPS: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <PaperIcon />, title: "Fetch", text: "Metadata, PDF and the paper's own figures, straight from arXiv." },
  { icon: <PenIcon />, title: "Script", text: "Gemini reads the whole paper and writes about 75 seconds of plain-English narration." },
  { icon: <MicIcon />, title: "Narrate", text: "Kokoro text-to-speech, timed word by word so the captions land exactly." },
  { icon: <FilmIcon />, title: "Render", text: "Captions, figures and gameplay, cut into a vertical 1080×1920 reel." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { before } = await searchParams;
  const { reels, nextBefore } = await listReels(before);
  // The newest listed reel, shown beside the form as the hero's figure.
  const featured = before ? undefined : reels[0];

  return (
    <>
      <section className="hero" id="make" aria-labelledby="hero-title">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">arXiv paper → 90-second reel</p>
            <h1 id="hero-title" className="hero-title">
              Research papers, explained in <em>ninety seconds</em>.
            </h1>
            <p className="lede">
              Paste an arXiv paper. An AI reads it, writes a short script, narrates it over gameplay and shows the
              paper&apos;s own figures. It takes a few minutes.
            </p>
            <SubmitForm />
            <p className="fine-print">
              A few reels per person per hour, and a daily limit for everyone. Papers that already have a reel open
              straight away.
            </p>
          </div>

          {featured && (
            <figure className="hero-figure">
              <Link href={`/reels/${featured.id}`} className="hero-figure-link">
                <img src={featured.thumbnailUrl} alt="" width={1080} height={1920} />
                <span className="duration">{formatDuration(featured.durationSeconds)}</span>
                <span className="play" aria-hidden>
                  <svg viewBox="0 0 24 24" width="22" height="22">
                    <path d="M8 5v14l11-7z" fill="currentColor" />
                  </svg>
                </span>
              </Link>
              <figcaption>
                <span className="fig-label">Figure 1.</span> {featured.title}{" "}
                <span className="muted">({shortAuthors(featured.authors, 1)}, arXiv {featured.arxivId})</span>
              </figcaption>
            </figure>
          )}
        </div>
      </section>

      <section className="container section" id="how" aria-labelledby="how-title">
        <header className="section-head">
          <p className="section-num" aria-hidden>
            §1
          </p>
          <div>
            <h2 id="how-title">How a reel is made</h2>
            <p className="muted section-note">Four stages, each a separate queue job, so a stage that fails is retried without redoing the ones before it.</p>
          </div>
        </header>
        <ol className="steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="step">
              <div className="step-top">
                <span className="step-num">1.{i + 1}</span>
                <span className="step-icon">{step.icon}</span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container section" id="gallery" aria-labelledby="gallery-title">
        <header className="section-head">
          <p className="section-num" aria-hidden>
            §2
          </p>
          <div>
            <h2 id="gallery-title">{before ? "Older reels" : "Recent reels"}</h2>
            <p className="muted section-note">
              Listed when the paper&apos;s license allows reusing its figures (such as CC BY). Other reels can still be
              watched by link.
            </p>
          </div>
        </header>
        {reels.length === 0 ? (
          <div className="empty">
            <p>No reels here yet.</p>
            <Link href="/#make">Make the first one →</Link>
          </div>
        ) : (
          <ul className="reel-grid">
            {reels.map((reel) => (
              <li key={reel.id}>
                <ReelCard reel={reel} />
              </li>
            ))}
          </ul>
        )}
        {(before || nextBefore) && (
          <nav className="pager" aria-label="Gallery pages">
            {before && <Link href="/#gallery">← Newest</Link>}
            {nextBefore && <Link href={`/?before=${encodeURIComponent(nextBefore)}#gallery`}>Older reels →</Link>}
          </nav>
        )}
      </section>
    </>
  );
}
