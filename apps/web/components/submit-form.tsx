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
      <label htmlFor="paper" className="field-label">
        arXiv paper
      </label>
      <div className="submit-row">
        <input
          id="paper"
          name="paper"
          type="text"
          inputMode="url"
          value={paper}
          onChange={(event) => setPaper(event.target.value)}
          placeholder="2305.18290"
          aria-describedby={error ? "paper-help paper-error" : "paper-help"}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={300}
          required
          disabled={pending}
        />
        <button type="submit" disabled={pending}>
          {pending ? "Starting…" : (
            <>
              Make the reel <ArrowIcon />
            </>
          )}
        </button>
      </div>
      <p id="paper-help" className="field-help">
        An arXiv ID or a link to its abstract or PDF page.
      </p>
      {error && (
        <p id="paper-error" className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
