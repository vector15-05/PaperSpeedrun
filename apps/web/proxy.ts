import { NextResponse, type NextRequest } from "next/server";

// Content Security Policy with a fresh nonce per request: the browser runs only
// scripts carrying this request's nonce (Next.js adds it to its own scripts by
// reading the policy from the request headers) and scripts they load. Media,
// images, fonts and API calls may come only from this site.

export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    // React's dev tools need eval; production doesn't.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Next.js and the animated components set inline styles.
    "style-src 'self' 'unsafe-inline'",
    // SpotlightCard's grain texture is an inline SVG data URL.
    "img-src 'self' data: blob:",
    "media-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  // Pages only: not the API and media (proxied to the API), static files, or prefetches.
  matcher: [
    {
      source: "/((?!api/|media/|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
