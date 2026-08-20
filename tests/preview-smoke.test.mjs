import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

/**
 * Boots the production build in the real Workers runtime via
 * `opennextjs-cloudflare preview` (wrangler dev) and exercises
 * /api/health and the home page over HTTP.
 *
 * Requires `npm run build:cf` to have run first.
 */
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.CF_PREVIEW_PORT ?? 8787);
const BASE = `http://127.0.0.1:${PORT}`;
const START_TIMEOUT_MS = 180_000;

// Resolve the adapter CLI entry so we can spawn it with `node` directly
// (spawning npm's `.cmd` shims fails with EINVAL in this Git Bash setup).
// Flat node_modules layout, so the package path is predictable.
const ADAPTER_PKG_JSON = path.join(
  ROOT,
  "node_modules",
  "@opennextjs",
  "cloudflare",
  "package.json",
);
const adapterPkg = JSON.parse(readFileSync(ADAPTER_PKG_JSON, "utf8"));
const CLI_ENTRY = path.join(
  path.dirname(ADAPTER_PKG_JSON),
  adapterPkg.bin["opennextjs-cloudflare"],
);

let preview;
let previewLog = "";

function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  if (process.platform === "win32") {
    try {
      execFile("taskkill", ["/pid", String(proc.pid), "/T", "/F"]);
    } catch {
      proc.kill("SIGKILL");
    }
  } else {
    proc.kill("SIGTERM");
  }
}

async function waitFor(fetch, description, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await fetch();
      return last;
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  console.error("----- preview log -----");
  console.error(previewLog);
  throw new Error(
    `Timed out waiting for ${description}: ${
      last?.message ?? last
    } (preview on ${BASE})`,
  );
}

test("preview worker serves /api/health and the home page", async (t) => {
  preview = spawn(
    process.execPath,
    [
      CLI_ENTRY,
      "preview",
      "--port",
      String(PORT),
      // First boot has no reason to hit the network or account APIs.
      "--local",
    ],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1" },
    },
  );
  preview.stdout.on("data", (chunk) => {
    previewLog += chunk;
  });
  preview.stderr.on("data", (chunk) => {
    previewLog += chunk;
  });
  t.after(() => killTree(preview));

  // ---- /api/health ---------------------------------------------------------
  const health = await waitFor(
    () => fetch(`${BASE}/api/health`),
    "/api/health to answer",
    START_TIMEOUT_MS,
  );
  assert.equal(health.status, 200, "health status must be 200");

  const healthBody = await health.json();
  assert.equal(healthBody.status, "ok");
  assert.equal(healthBody.service, "bharath-reports");
  assert.equal(typeof healthBody.env, "string");
  assert.equal(typeof healthBody.time, "string");

  // Health data must never be cached: the central rule (/api/:path*)
  // and the route-level header must agree.
  assert.equal(
    health.headers.get("cache-control"),
    "no-store",
    "health response must be Cache-Control: no-store",
  );

  // Central production security headers, applied by the routing layer.
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-frame-options"), "DENY");
  assert.equal(health.headers.get("referrer-policy"), "no-referrer");
  assert.match(health.headers.get("permissions-policy") ?? "", /^camera=\(\)/);

  // ---- home page -----------------------------------------------------------
  const home = await waitFor(
    () => fetch(`${BASE}/`),
    "home page to render",
    START_TIMEOUT_MS,
  );
  assert.equal(home.status, 200, "home page must render with 200");
  assert.match(home.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await home.text();
  assert.match(html, /Bharath Reports/, "home page must carry the brand title");
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.equal(home.headers.get("x-frame-options"), "DENY");
});
