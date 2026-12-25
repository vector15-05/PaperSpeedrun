import path from "node:path";
import type { NextConfig } from "next";

// The browser calls the API through this app's own origin: /api/* and /media/*
// are passed to the API server. In production Caddy routes those paths to the
// API directly and these rewrites aren't reached. Rewrites are fixed at build
// time, so API_URL must be set when building, not only when running.
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:3001";

/** No camera, microphone, location, payments or USB: the site uses none of them. */
const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";

const config: NextConfig = {
  // A self-contained server in .next/standalone, for a small Docker image.
  output: "standalone",
  // The repo is a monorepo: trace dependencies from its root.
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  poweredByHeader: false,
  // Type-checked by `bun run typecheck` (TypeScript 7), which Next's build can't run.
  typescript: { ignoreBuildErrors: true },
  // Baseline headers for every response, also when not behind Caddy (local runs).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${apiUrl}/:path*` },
      { source: "/media/:path*", destination: `${apiUrl}/media/:path*` },
    ];
  },
};

export default config;
