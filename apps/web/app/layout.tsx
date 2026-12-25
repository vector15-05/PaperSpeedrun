import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import Link from "next/link";
import type { ReactNode } from "react";
import GradientText from "@/components/reactbits/GradientText";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "PaperSpeedrun: research papers as 90-second reels", template: "%s · PaperSpeedrun" },
  description:
    "Paste an arXiv paper. An AI writes a short script from it, narrates it over gameplay and shows the paper's own figures.",
};

// Every page renders per request, so each gets its own CSP nonce (proxy.ts).
export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: "#07080b" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <header className="site-header">
          <div className="container header-row">
            <Link href="/" className="brand" aria-label="PaperSpeedrun home">
              <span className="brand-mark" aria-hidden />
              Paper
              <GradientText colors={["#8fd16a", "#3fd4c4", "#a78bfa", "#8fd16a"]} animationSpeed={6}>
                Speedrun
              </GradientText>
            </Link>
            <nav>
              <Link href="/#how">How it works</Link>
              <Link href="/#gallery">Gallery</Link>
              <Link href="/#make" className="nav-cta">
                Make a reel
              </Link>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <div className="container">
            <p>
              Scripts are written by AI from each paper and can get results wrong: the paper is the source of
              truth. Every reel links to its paper and license.
            </p>
            <p>
              Not affiliated with arXiv. Gameplay footage is from Minecraft; not affiliated with Mojang or
              Microsoft. Animated components from{" "}
              <a href="https://reactbits.dev" target="_blank" rel="noopener noreferrer">
                React Bits
              </a>
              .
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
