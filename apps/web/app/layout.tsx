import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "PaperSpeedrun: research papers as 90-second reels", template: "%s · PaperSpeedrun" },
  description:
    "Paste an arXiv paper. An AI writes a short script from it, narrates it over gameplay and shows the paper's own figures.",
};

export const viewport: Viewport = { themeColor: "#0e1013" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            Paper<span>Speedrun</span>
          </Link>
          <nav>
            <Link href="/#make">Make a reel</Link>
            <Link href="/#gallery">Gallery</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <p>
            Scripts are written by AI from each paper and can get results wrong: the paper is the source of
            truth. Every reel links to its paper and license.
          </p>
          <p>
            Not affiliated with arXiv. Gameplay footage is from Minecraft; not affiliated with Mojang or
            Microsoft.
          </p>
        </footer>
      </body>
    </html>
  );
}
