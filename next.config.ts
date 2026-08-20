import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), midi=(), screen-wake-lock=()",
  },
];

const noStoreHeaders = {
  key: "Cache-Control",
  value: "private, no-store",
};

const nextConfig: NextConfig = {
  async headers() {
    return [
      // Public marketing pages intentionally have no cache override here;
      // Next/Vercel may cache their static output normally.
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      // No authenticated or medical API belongs in Vercel. This rule is a
      // safe default for the sanitized health check and future non-medical
      // endpoints.
      {
        source: "/api/:path*",
        headers: [noStoreHeaders],
      },
      // The authenticated shell must never be stored by an intermediary.
      {
        source: "/app/:path*",
        headers: [noStoreHeaders],
      },
    ];
  },
};

export default nextConfig;
