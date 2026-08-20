// Health endpoint for the Worker runtime. Sanitized on purpose:
// no host information, no secret values, no dependency versions.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(
    JSON.stringify({
      status: "ok",
      service: "bharath-reports",
      env: process.env.NEXTJS_ENV ?? "production",
      time: new Date().toISOString(),
    }),
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        // Explicit no-store on the route itself, in addition to the central
        // next.config.ts rule for /api/:path* (defense in depth).
        "Cache-Control": "no-store",
      },
    },
  );
}
