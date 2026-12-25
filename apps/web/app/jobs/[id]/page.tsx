import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobProgress } from "@/components/job-progress";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { getJob } from "@/lib/api";

export const metadata: Metadata = { title: "Making a reel", robots: { index: false } };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getJob(id);
  if (!data) notFound();

  return (
    <section className="container narrow">
      <SpotlightCard className="job-card" spotlightColor="#8fd16a" intensity={0.08} spotlightSize={380} proximity={0}>
        <p className="eyebrow">arXiv {data.job.arxivId}</p>
        <JobProgress initial={data} />
      </SpotlightCard>
    </section>
  );
}
