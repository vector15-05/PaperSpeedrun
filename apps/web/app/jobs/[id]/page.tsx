import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobProgress } from "@/components/job-progress";
import { getJob } from "@/lib/api";

export const metadata: Metadata = { title: "Making a reel", robots: { index: false } };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getJob(id);
  if (!data) notFound();

  return (
    <section className="container narrow">
      <div className="job-card">
        <p className="eyebrow">arXiv {data.job.arxivId}</p>
        <JobProgress initial={data} />
      </div>
    </section>
  );
}
