import Link from "next/link";
import { ReelCard } from "@/components/reel-card";
import { SubmitForm } from "@/components/submit-form";
import { listReels } from "@/lib/api";

export default async function Home({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { before } = await searchParams;
  const { reels, nextBefore } = await listReels(before);

  return (
    <>
      <section className="hero" id="make">
        <h1>Research papers, explained in 90 seconds.</h1>
        <p className="lede">
          Paste an arXiv paper. An AI reads it, writes a short script, narrates it over gameplay and shows the
          paper&apos;s own figures. It takes a few minutes.
        </p>
        <SubmitForm />
        <p className="fine-print">
          A few reels per person per hour, and a daily limit for everyone. Papers that already have a reel open
          straight away.
        </p>
      </section>

      <section id="gallery">
        <h2>{before ? "Older reels" : "Recent reels"}</h2>
        {reels.length === 0 ? (
          <p className="muted">No reels here yet.</p>
        ) : (
          <div className="reel-grid">
            {reels.map((reel) => (
              <ReelCard key={reel.id} reel={reel} />
            ))}
          </div>
        )}
        <nav className="pager">
          {before && <Link href="/#gallery">← Newest</Link>}
          {nextBefore && <Link href={`/?before=${encodeURIComponent(nextBefore)}#gallery`}>Older reels →</Link>}
        </nav>
        <p className="fine-print">
          The gallery lists papers whose license allows reusing their figures (such as CC BY). Other reels can
          still be watched by link.
        </p>
      </section>
    </>
  );
}
