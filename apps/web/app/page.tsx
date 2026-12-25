import Link from "next/link";
import type { ReactNode } from "react";
import { FilmIcon, MicIcon, PaperIcon, PenIcon } from "@/components/icons";
import Aurora from "@/components/reactbits/Aurora";
import BlurText from "@/components/reactbits/BlurText";
import ShinyText from "@/components/reactbits/ShinyText";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { ReelCard } from "@/components/reel-card";
import { SubmitForm } from "@/components/submit-form";
import { listReels } from "@/lib/api";

const STEPS: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <PaperIcon />, title: "Fetch", text: "Metadata, PDF and the paper's own figures, straight from arXiv." },
  { icon: <PenIcon />, title: "Script", text: "Gemini reads the whole paper and writes about 75 seconds of plain-English narration." },
  { icon: <MicIcon />, title: "Narrate", text: "Kokoro text-to-speech, timed word by word so the captions land exactly." },
  { icon: <FilmIcon />, title: "Render", text: "Captions, figures and gameplay, cut into a vertical 1080×1920 reel." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { before } = await searchParams;
  const { reels, nextBefore } = await listReels(before);

  return (
    <>
      <section className="hero" id="make">
        <div className="hero-bg" aria-hidden>
          <Aurora colorStops={["#3fd4c4", "#8fd16a", "#7c5cff"]} amplitude={1} blend={0.6} speed={0.6} height={0.38} opacity={0.62} dpr={1} intro={false} />
        </div>
        <div className="container hero-inner">
          <span className="badge">
            <span className="badge-dot" aria-hidden />
            <ShinyText text="AI-narrated reels · 60 to 90 seconds · from the paper itself" color="#a3a9b3" shineColor="#ffffff" speed={3} />
          </span>
          <BlurText
            as="h1"
            text="Research papers, explained in 90 seconds."
            className="hero-title"
            animateBy="words"
            delay={80}
            trigger="load"
          />
          <p className="lede">
            Paste an arXiv paper. An AI reads it, writes a short script, narrates it over gameplay and shows the
            paper&apos;s own figures. It takes a few minutes.
          </p>
          <SpotlightCard className="submit-card" spotlightColor="#8fd16a" intensity={0.12} spotlightSize={320}>
            <SubmitForm />
          </SpotlightCard>
          <p className="fine-print">
            A few reels per person per hour, and a daily limit for everyone. Papers that already have a reel open
            straight away.
          </p>
        </div>
      </section>

      <section className="container section" id="how" aria-labelledby="how-title">
        <p className="eyebrow">The pipeline</p>
        <h2 id="how-title">How a reel is made</h2>
        <ol className="steps">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <SpotlightCard className="step-card" spotlightColor="#3fd4c4" intensity={0.14} spotlightSize={200}>
                <div className="step-top">
                  <span className="step-icon">{step.icon}</span>
                  <span className="step-num">0{i + 1}</span>
                </div>
                <h3>{step.title}</h3>
                <p className="muted">{step.text}</p>
              </SpotlightCard>
            </li>
          ))}
        </ol>
      </section>

      <section className="container section" id="gallery" aria-labelledby="gallery-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">Gallery</p>
            <h2 id="gallery-title">{before ? "Older reels" : "Recent reels"}</h2>
          </div>
          <p className="fine-print section-note">
            Listed when the paper&apos;s license allows reusing its figures (such as CC BY). Other reels can still
            be watched by link.
          </p>
        </div>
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
      </section>
    </>
  );
}
