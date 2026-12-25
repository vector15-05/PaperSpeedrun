import Link from "next/link";
import type { ReelJson } from "@ps/api/types";
import { formatDuration, shortAuthors } from "@/lib/format";

export function ReelCard({ reel }: { reel: ReelJson }) {
  return (
    <Link href={`/reels/${reel.id}`} className="reel-card">
      <div className="reel-thumb">
        <img src={reel.thumbnailUrl} alt="" width={1080} height={1920} loading="lazy" />
        <span className="duration">{formatDuration(reel.durationSeconds)}</span>
        <span className="play" aria-hidden>
          <svg viewBox="0 0 24 24" width="20" height="20">
            <path d="M8 5v14l11-7z" fill="currentColor" />
          </svg>
        </span>
      </div>
      <div className="reel-meta">
        <p className="reel-id">arXiv {reel.arxivId}</p>
        <h3>{reel.title}</h3>
        <p className="reel-authors">{shortAuthors(reel.authors, 2)}</p>
      </div>
    </Link>
  );
}
