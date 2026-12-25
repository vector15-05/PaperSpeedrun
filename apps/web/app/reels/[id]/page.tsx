import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { getReel as fetchReel } from "@/lib/api";
import { formatDate, formatDuration, licenseLabel } from "@/lib/format";

type Props = { params: Promise<{ id: string }> };

// One request per page view, shared by the metadata and the page.
const getReel = cache(fetchReel);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reel = await getReel((await params).id);
  if (!reel) return {};
  return {
    title: reel.title,
    description: `A ${formatDuration(reel.durationSeconds)} AI-narrated summary of arXiv ${reel.arxivId}.`,
    // Unlisted reels are watchable by link but kept out of search engines.
    robots: reel.inGallery ? undefined : { index: false },
  };
}

export default async function ReelPage({ params }: Props) {
  const reel = await getReel((await params).id);
  if (!reel) notFound();

  return (
    <article className="reel-page">
      <div className="player">
        <div className="player-glow" aria-hidden />
        <video
          src={reel.videoUrl}
          poster={reel.thumbnailUrl}
          controls
          playsInline
          preload="metadata"
          aria-label={`Reel: ${reel.title}`}
        />
      </div>

      <SpotlightCard className="reel-info" spotlightColor="#8fd16a" intensity={0.08} spotlightSize={420} proximity={0}>
        <p className="eyebrow">
          arXiv {reel.arxivId} · {formatDuration(reel.durationSeconds)}
        </p>
        <h1>{reel.title}</h1>
        <p className="authors">{reel.authors.join(", ")}</p>

        <div className="actions">
          <a className="button" href={reel.absUrl} target="_blank" rel="noopener noreferrer">
            Read the paper
          </a>
          <a className="button button-quiet" href={reel.videoUrl} download={`paperspeedrun-${reel.arxivId}.mp4`}>
            Download the reel
          </a>
        </div>

        <div className="callout">
          <p>
            <strong>Written by AI.</strong> The script was generated from the paper and can misstate results. Treat it as a
            pointer to the paper, not a substitute.
          </p>
        </div>

        <section>
          <h2>Known issues</h2>
          {reel.knownIssues.length === 0 ? (
            <p className="muted">
              None found yet. This script hasn&apos;t been checked claim by claim; automatic checking against
              the paper is being built.
            </p>
          ) : (
            <ul className="issues">
              {reel.knownIssues.map((issue) => (
                <li key={issue.quote}>
                  <span className={`verdict verdict-${issue.verdict}`}>{issue.verdict}</span>
                  <q>{issue.quote}</q>
                  <p>{issue.note}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <dl className="facts">
          <dt>Paper license</dt>
          <dd>
            {reel.license ? (
              <a href={reel.license} target="_blank" rel="noopener noreferrer">
                {licenseLabel(reel.license)}
              </a>
            ) : (
              licenseLabel(null)
            )}
          </dd>
          <dt>Made</dt>
          <dd>{formatDate(reel.createdAt)}</dd>
          <dt>Listed</dt>
          <dd>
            {reel.inGallery
              ? "In the gallery"
              : "Not in the gallery, because the paper's license doesn't clearly allow reusing its figures. Anyone with the link can watch it."}
          </dd>
        </dl>

        <p>
          <Link href="/#gallery">← All reels</Link>
        </p>
      </SpotlightCard>
    </article>
  );
}
