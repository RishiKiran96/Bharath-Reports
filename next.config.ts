import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/**
 * Sources that must never be cached (health data).
 *
 * Rule: every API route starts with /api/ and is no-store by default.
 * When authenticated / medical pages land (e.g. /reports/:path*), add their
 * path patterns to this list — the OpenNext routing layer applies these
 * headers in the Worker on every request.
 */
const NO_STORE_SOURCES: string[] = [
  "/api/:path*",
  // "/reports/:path*",   // future: authenticated medical pages
  // "/family/:path*",    // future: authenticated medical pages
];

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), browsing-topics=(), payment=(), usb=()",
  },
  // CSP is intentionally NOT set here yet: Next.js 16 inlines its hydration
  // bootstrap scripts, so a correct CSP needs a per-request nonce injected by
  // middleware. That lands together with the auth milestone — until then a
  // static CSP would either break the app or be misleading (unsafe-inline).
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // Central production response headers for the whole app.
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
      // Health data must never be cached. (One entry per path — Next.js
      // headers() requires `source` to be a single string.)
      ...NO_STORE_SOURCES.map((source) => ({
        source,
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Pragma", value: "no-cache" },
        ],
      })),
    ];
  },
};

// Integrates the Next.js dev server with the OpenNext Cloudflare adapter
// (needed for local bindings during development; no-op for production build).
initOpenNextCloudflareForDev();

export default nextConfig;
