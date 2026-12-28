import type { NextConfig } from "next";

// Self-hosted single-origin deployment:
// - Next binds loopback only (dev/start scripts use --hostname 127.0.0.1 --port 4101).
// - nginx terminates TLS publicly and proxies / to this process; /api/v1 is
//   rewritten same-origin to the dedicated API process on loopback 4102.
// - Only loopback origins are allowed in the rewrite target: a browser-visible
//   env var is never consulted (defeeds SSRF-style header/env leakage).
function apiInternalOrigin(): string {
  const raw = process.env.API_INTERNAL_ORIGIN;
  if (!raw) return "http://127.0.0.1:4102";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("API_INTERNAL_ORIGIN is not a valid absolute URL");
  }
  const host = url.hostname;
  const isLoopback =
    host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  const hasCredentials = url.username !== "" || url.password !== "";
  const hasPathQueryOrHash = url.pathname !== "/" && url.pathname !== "";
  if (
    url.protocol !== "http:" ||
    !isLoopback ||
    hasCredentials ||
    hasPathQueryOrHash ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    // Do not echo the configured value back — it may contain secrets.
    throw new Error(
      "API_INTERNAL_ORIGIN must be a bare loopback http:// origin (no userinfo, path, query or hash)",
    );
  }
  return url.origin;
}

// CSP: no external scripts, fonts or connections. Next inline bootstrap needs
// 'unsafe-inline' for its inline runtime script (no nonce support without
// middleware per-request); styles are local Tailwind output only.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiInternalOrigin()}/api/v1/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
      // Private app shells must never be cached anywhere.
      {
        source: "/login",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/records",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/admin",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
