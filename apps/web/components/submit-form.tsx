"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { ErrorResponse, SubmitResponse } from "@ps/api/types";
import { ArrowIcon } from "@/components/icons";

// Submit a paper: go to its reel if it already has one, otherwise to its job page.

export function SubmitForm() {
  const router = useRouter();
  const [paper, setPaper] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paper.trim()) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ paper: paper.trim() }),
      });
      const body = (await res.json().catch(() => null)) as SubmitResponse | ErrorResponse | null;
      if (!res.ok || !body || "error" in body) {
        setError(body && "error" in body ? body.error : `Something went wrong (${res.status}). Try again.`);
        setPending(false);
        return;
      }
      router.push("reel" in body ? `/reels/${body.reel.id}` : `/jobs/${body.job.id}`);
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <form className="submit-form" onSubmit={onSubmit}>
      <label htmlFor="paper" className="visually-hidden">
        arXiv ID or link
      </label>
      <div className="submit-row">
        <input
          id="paper"
          name="paper"
          value={paper}
          onChange={(event) => setPaper(event.target.value)}
          placeholder="arXiv ID or link, e.g. 2305.18290"
          autoComplete="off"
          spellCheck={false}
          maxLength={300}
          required
          disabled={pending}
        />
        <button type="submit" disabled={pending || !paper.trim()}>
          {pending ? "Starting…" : (
            <>
              Make the reel <ArrowIcon />
            </>
          )}
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
