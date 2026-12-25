import "server-only";
import type { JobResponse, ReelJson, ReelListResponse } from "@ps/api/types";

// Server-side reads from the API. Pages render on each request, so the gallery
// and job status are always current.

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3001";

async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${path} answered ${res.status}`);
  return (await res.json()) as T;
}

export async function listReels(before?: string): Promise<ReelListResponse> {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return (await get<ReelListResponse>(`/reels${query}`)) ?? { reels: [], nextBefore: null };
}

export async function getReel(id: string): Promise<ReelJson | null> {
  return (await get<{ reel: ReelJson }>(`/reels/${encodeURIComponent(id)}`))?.reel ?? null;
}

export async function getJob(id: string): Promise<JobResponse | null> {
  return get<JobResponse>(`/jobs/${encodeURIComponent(id)}`);
}
