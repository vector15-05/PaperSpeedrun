import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Crimson_Pro } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

// Design: design-system/paperspeedrun/MASTER.md (scholarly editorial, dark).
// next/font downloads the fonts at build time and serves them from this site,
// so the CSP's font-src 'self' holds.
const serif = Crimson_Pro({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-serif" });
// Next has no metrics for these two to build size-matched fallbacks from; the
// CSS font stacks in globals.css are the fallbacks instead.
const sans = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-sans", adjustFontFallback: false });
const mono = Atkinson_Hyperlegible_Mono({ subsets: ["latin"], variable: "--font-mono", adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: "PaperSpeedrun: research papers as 90-second reels", template: "%s · PaperSpeedrun" },
  description:
    "Paste an arXiv paper. An AI writes a short script from it, narrates it over gameplay and shows the paper's own figures.",
};

// Every page renders per request, so each gets its own CSP nonce (proxy.ts).
export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: "#0a0f1c" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <div className="aurora" aria-hidden />
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <header className="site-header">
          <div className="container header-row">
            <Link href="/" className="brand" aria-label="PaperSpeedrun home">
              Paper<em>Speedrun</em>
            </Link>
            <nav aria-label="Main">
              <Link href="/#how">How it works</Link>
              <Link href="/#gallery">Gallery</Link>
              <Link href="/#make" className="nav-cta">
                Make a reel
              </Link>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site-footer">
          <div className="container footer-grid">
            <p className="footer-brand">
              Paper<em>Speedrun</em>
            </p>
            <div>
              <p>
                Scripts are written by AI from each paper and can get results wrong: the paper is the source of
                truth. Every reel links to its paper and license.
              </p>
              <p>
                Not affiliated with arXiv. Gameplay footage is from Minecraft; not affiliated with Mojang or
                Microsoft.
              </p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
