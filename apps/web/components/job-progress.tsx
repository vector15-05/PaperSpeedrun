"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { JobJson, JobResponse, JobStatus } from "@ps/api/types";

// The job page's live part: polls the job and shows each stage's state. When
// the reel is ready it moves on to the reel's page.

const POLL_MS = 3000;

const STAGES = [
  { status: "fetching", label: "Fetching the paper", detail: "Metadata, PDF and figures from arXiv" },
  { status: "scripting", label: "Writing the script", detail: "Gemini reads the paper and writes about 75 seconds of narration" },
  { status: "tts", label: "Recording the narration", detail: "Text to speech, timed word by word for the captions" },
  { status: "rendering", label: "Rendering the video", detail: "Captions, figures and gameplay, put together" },
] as const satisfies { status: JobStatus; label: string; detail: string }[];

const HEADINGS: Partial<Record<JobStatus, string>> = {
  done: "Your reel is ready",
  failed: "This reel couldn't be made",
};

type StageState = "pending" | "running" | "done" | "failed";

/** A failed job keeps its status in currentStage, as the queue names it. */
const STATUS_OF_STAGE: Record<string, JobStatus> = {
  fetch: "fetching",
  script: "scripting",
  tts: "tts",
  render: "rendering",
};

function stageStates(job: JobJson): StageState[] {
  if (job.status === "done") return STAGES.map(() => "done");
  const status = job.status === "failed" ? STATUS_OF_STAGE[job.currentStage ?? ""] : job.status;
  const current = STAGES.findIndex((stage) => stage.status === status);
  if (current === -1) return STAGES.map(() => "pending"); // queued
  const active: StageState = job.status === "failed" ? "failed" : "running";
  return STAGES.map((_, i) => (i < current ? "done" : i === current ? active : "pending"));
}

function elapsed(fromIso: string, toMs: number): string {
  const seconds = Math.max(0, Math.round((toMs - new Date(fromIso).getTime()) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function JobProgress({ initial }: { initial: JobResponse }) {
  const router = useRouter();
  const [job, setJob] = useState(initial.job);
  const [now, setNow] = useState(() => Date.now());
  const [offline, setOffline] = useState(false);
  const finished = job.status === "done" || job.status === "failed";

  useEffect(() => {
    if (finished) return;
    const poll = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${job.id}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        setJob(((await res.json()) as JobResponse).job);
        setOffline(false);
      } catch {
        setOffline(true);
      }
    }, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [finished, job.id]);

  useEffect(() => {
    if (job.status === "done" && job.reelId) router.replace(`/reels/${job.reelId}`);
  }, [job.status, job.reelId, router]);

  const states = stageStates(job);
  // Done stages count fully, the running one half.
  const progress = (states.filter((x) => x === "done").length + states.filter((x) => x === "running").length * 0.5) / STAGES.length;

  return (
    <div className="job">
      <h1>{HEADINGS[job.status] ?? "Making your reel"}</h1>
      <div
        className={`progress${job.status === "failed" ? " progress-failed" : ""}`}
        role="progressbar"
        aria-label="Progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
      >
        <span style={{ width: `${progress * 100}%` }} />
      </div>
      <ol className="stages">
        {STAGES.map((stage, i) => (
          <li key={stage.status} className={`stage stage-${states[i]}`}>
            <span className="stage-dot" aria-hidden />
            <div>
              <strong>{stage.label}</strong>
              <span className="stage-state">
                {states[i] === "running" && (job.attempts > 1 ? ` · retry ${job.attempts - 1}` : " · working")}
                {states[i] === "failed" && " · failed"}
              </span>
              <p className="muted">{stage.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      {job.status === "queued" && <p className="muted">Waiting for a free worker…</p>}
      {!finished && (
        <p className="muted">
          Started {elapsed(job.createdAt, now)} ago. Usually takes 2 to 10 minutes; you can leave this page and
          come back to the same link.
          {offline && " (Lost contact with the server; still retrying.)"}
        </p>
      )}

      {job.status === "done" && (
        <p>
          Done. <Link href={`/reels/${job.reelId}`}>Watch the reel →</Link>
        </p>
      )}

      {job.status === "failed" && (
        <div className="callout callout-error">
          <p>
            Some papers can&apos;t be processed (for example,
            no PDF or text arXiv can serve), and the script model is sometimes overloaded. You can{" "}
            <Link href="/#make">submit it again</Link> later.
          </p>
          {job.error && (
            <details>
              <summary>Technical details</summary>
              <pre>{job.error}</pre>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
