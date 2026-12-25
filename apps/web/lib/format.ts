/** "http://creativecommons.org/licenses/by-nc-sa/4.0/" -> "CC BY-NC-SA 4.0" */
export function licenseLabel(url: string | null): string {
  if (!url) return "No license listed";
  const cc = url.match(/creativecommons\.org\/licenses\/([a-z-]+)\/([\d.]+)/);
  if (cc) return `CC ${cc[1]!.toUpperCase()} ${cc[2]}`;
  const zero = url.match(/creativecommons\.org\/publicdomain\/zero\/([\d.]+)/);
  if (zero) return `CC0 ${zero[1]}`;
  if (url.includes("arxiv.org/licenses/nonexclusive-distrib")) return "arXiv non-exclusive license";
  return "Other license";
}

/** 68.7 -> "1:08" (rounded down, as video players show it) */
export function formatDuration(seconds: number): string {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** The first few authors, then "et al." */
export function shortAuthors(authors: string[], max = 3): string {
  if (authors.length <= max) return authors.join(", ");
  return `${authors.slice(0, max).join(", ")} et al.`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
