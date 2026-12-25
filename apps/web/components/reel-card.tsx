import Link from "next/link";
import type { ReelJson } from "@ps/api/types";
import { formatDuration, shortAuthors } from "@/lib/format";

export function ReelCard({ reel }: { reel: ReelJson }) {
  return (
    <Link href={`/reels/${reel.id}`} className="reel-card">
      <div className="reel-thumb">
        <img src={reel.thumbnailUrl} alt="" loading="lazy" />
        <span className="duration">{formatDuration(reel.durationSeconds)}</span>
      </div>
      <h3>{reel.title}</h3>
      <p className="muted">{shortAuthors(reel.authors, 2)}</p>
    </Link>
  );
}
