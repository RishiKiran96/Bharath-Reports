import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const ROOT = new URL("..", import.meta.url);

/**
 * Validates the OpenNext Cloudflare production build artifact
 * (run `npm run build:cf` first).
 *
 * The worker entry cannot be imported in Node (the adapter emits
 * `cloudflare:*` imports resolved only by workerd), so this test verifies
 * the artifact structurally, including the production header contract
 * compiled into the routing layer.
 */
test("worker entry exists with the OpenNext default fetch export", async () => {
  const workerPath = new URL(".open-next/worker.js", ROOT);
  const info = await stat(workerPath);
  assert.ok(info.size > 1000, "worker.js should be a real bundle");

  const source = await readFile(workerPath, "utf8");
  assert.match(
    source,
    /export\s+default\s*\{[\s\S]*async\s+fetch\(request,\s*env,\s*ctx\)/,
    "worker.js must export the default { fetch(request, env, ctx) } entry",
  );
  assert.match(
    source,
    /middleware\/handler\.mjs/,
    "worker.js must wire the OpenNext middleware handler",
  );
});

test("static assets bundle includes the immutable-cache contract", async () => {
  const assetsDir = new URL(".open-next/assets/", ROOT);
  const headers = await readFile(new URL("_headers", assetsDir), "utf8");
  assert.match(headers, /\/_next\/static\/\*\s+Cache-Control:\s*public,max-age=\d+,immutable/);

  const buildId = (await readFile(new URL("BUILD_ID", assetsDir), "utf8")).trim();
  assert.ok(buildId.length > 0, "BUILD_ID must be present");
  await stat(new URL(`_next/static/${buildId}/`, assetsDir));
});

test("production header contract is compiled into the routing layer", async () => {
  const manifest = JSON.parse(
    await readFile(
      new URL(
        ".open-next/server-functions/default/.next/routes-manifest.json",
        ROOT,
      ),
      "utf8",
    ),
  );

  assert.ok(Array.isArray(manifest.headers), "routes-manifest must carry header rules");

  const global = manifest.headers.find((r) => r.source === "/:path*");
  assert.ok(global, "global /:path* header rule must exist");
  const byName = Object.fromEntries(global.headers.map((h) => [h.key, h.value]));
  assert.equal(byName["X-Content-Type-Options"], "nosniff");
  assert.equal(byName["X-Frame-Options"], "DENY");
  assert.equal(byName["Referrer-Policy"], "no-referrer");
  assert.match(byName["Permissions-Policy"] ?? "", /^camera=\(\)/);

  const api = manifest.headers.find((r) => r.source === "/api/:path*");
  assert.ok(api, "/api/:path* no-store rule must exist");
  const apiByName = Object.fromEntries(api.headers.map((h) => [h.key, h.value]));
  assert.equal(apiByName["Cache-Control"], "no-store");
});

test("wrangler.jsonc points at the OpenNext artifact", async () => {
  const config = await readFile(new URL("wrangler.jsonc", ROOT), "utf8");
  assert.match(config, /"main"\s*:\s*"\.open-next\/worker\.js"/);
  assert.match(config, /"directory"\s*:\s*"\.open-next\/assets"/);
  assert.match(config, /"nodejs_compat"/);
  assert.doesNotMatch(config, /"account_id"\s*:/);
  assert.doesNotMatch(config, /"r2_buckets"\s*:/);
  assert.doesNotMatch(config, /"NEXT_INC_CACHE_R2_BUCKET"/);
});
