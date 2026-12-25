import Link from "next/link";
import type { ReelJson } from "@ps/api/types";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { formatDuration, shortAuthors } from "@/lib/format";

export function ReelCard({ reel }: { reel: ReelJson }) {
  return (
    <SpotlightCard className="reel-card" spotlightColor="#8fd16a" intensity={0.18} spotlightSize={220} proximity={40}>
      <Link href={`/reels/${reel.id}`} className="reel-link">
        <div className="reel-thumb">
          <img src={reel.thumbnailUrl} alt="" loading="lazy" />
          <span className="duration">{formatDuration(reel.durationSeconds)}</span>
          <span className="play" aria-hidden>
            <svg viewBox="0 0 24 24" width="22" height="22">
              <path d="M8 5v14l11-7z" fill="currentColor" />
            </svg>
          </span>
        </div>
        <div className="reel-meta">
          <p className="reel-id">arXiv {reel.arxivId}</p>
          <h3>{reel.title}</h3>
          <p className="muted">{shortAuthors(reel.authors, 2)}</p>
        </div>
      </Link>
    </SpotlightCard>
  );
}
