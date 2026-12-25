import Link from "next/link";

export default function NotFound() {
  return (
    <section className="container narrow">
      <h1>Not found</h1>
      <p className="muted">That reel or job doesn&apos;t exist, or the link is incomplete.</p>
      <p>
        <Link href="/">Back to the gallery</Link>
      </p>
    </section>
  );
}
