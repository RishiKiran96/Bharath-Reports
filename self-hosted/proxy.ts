import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";

// First-party, server-side page-view forwarding to the self-hosted Umami
// instance. No browser script, no cookies, no query strings, no health data.
// Admin routes and API calls are never tracked.
const PAGE_TITLES: Record<string, string> = {
  "/": "Bharath Reports",
  "/login": "Sign in",
  "/records": "Records",
};

function clientIp(req: NextRequest): string | null {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf && isIP(cf)) return cf;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    for (const part of xff.split(",")) {
      const candidate = part.trim();
      if (isIP(candidate)) return candidate;
    }
  }
  return null;
}

function sanitizedReferrer(raw: string | null): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    const sameHost = u.hostname === "bharathreports.com" || u.hostname.endsWith(".bharathreports.com");
    // Same-site navigation: path only (no query/hash). External: origin only.
    return sameHost ? u.pathname : `${u.origin}/`;
  } catch {
    return undefined;
  }
}

export function proxy(req: NextRequest) {
  if (req.method !== "GET") return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (!(path in PAGE_TITLES)) return NextResponse.next();

  const dest = req.headers.get("sec-fetch-dest");
  const isPrefetch = (req.headers.get("sec-purpose") ?? "").includes("prefetch") || req.headers.get("purpose") === "prefetch";
  const isRsc = req.headers.get("rsc") === "1" || dest === "empty" || (req.headers.get("accept") ?? "").includes("text/x-component");
  if (isPrefetch || isRsc) return NextResponse.next();

  const internalUrl = process.env.UMAMI_INTERNAL_URL;
  const websiteId = process.env.UMAMI_WEBSITE_ID;
  if (!internalUrl || !websiteId) return NextResponse.next();

  const ip = clientIp(req);
  const uaRaw = req.headers.get("user-agent");
  const userAgent = uaRaw && uaRaw.length <= 500 ? uaRaw : undefined;
  const lang = (req.headers.get("accept-language") ?? "").split(",")[0]?.trim().slice(0, 20);
  const referrer = sanitizedReferrer(req.headers.get("referer"));
  const payload: Record<string, unknown> = {
    website: websiteId,
    hostname: "bharathreports.com",
    url: path,
    title: PAGE_TITLES[path],
  };
  if (ip) payload.ip = ip;
  if (userAgent) payload.userAgent = userAgent;
  if (lang) payload.language = lang;
  if (referrer) payload.referrer = referrer;

  void fetch(`${internalUrl}/api/send`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(1200),
    headers: { "content-type": "application/json", "user-agent": "BharathReports-Telemetry/1.0" },
    body: JSON.stringify({ type: "event", payload }),
  }).catch(() => {});

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/records"],
};
