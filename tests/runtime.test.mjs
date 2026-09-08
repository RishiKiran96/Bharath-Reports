import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import test from "node:test";

const host = "127.0.0.1";
let server;
let baseUrl;

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, host, resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => {
    probe.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

async function waitForServer(url, child, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`next start exited before becoming ready (code ${child.exitCode})`);
    }
    try {
      const response = await fetch(url);
      if (response.status < 500) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`next start did not become ready within ${timeoutMs}ms`);
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  server.kill("SIGTERM");
  await Promise.race([
    once(server, "exit"),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  if (server.exitCode === null) server.kill("SIGKILL");
}

test.before(async () => {
  const port = await freePort();
  baseUrl = `http://${host}:${port}`;
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", host, "--port", String(port)],
    {
      cwd: new URL("..", import.meta.url),
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  await waitForServer(`${baseUrl}/api/health`, server);
});

test.after(async () => {
  await stopServer();
});

test("health is sanitized and never stored", async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
  assert.match(response.headers.get("cache-control") ?? "", /private/);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
});

test("health and home include central security headers", async () => {
  for (const path of ["/api/health", "/"]) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(
      response.headers.get("referrer-policy"),
      "no-referrer",
    );
    assert.match(response.headers.get("permissions-policy") ?? "", /camera=\(\)/);
    assert.match(response.headers.get("strict-transport-security") ?? "", /max-age=63072000/);
  }
});

test("authenticated and invite-bearing shells are never cacheable", async () => {
  for (const path of [
    "/dashboard",
    "/people/new",
    "/search",
    "/settings",
    "/export",
    "/help",
    "/onboarding",
    "/login?invite=synthetic-token",
    "/start?invite=synthetic-token",
  ]) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200, `${path} should render its client shell`);
    assert.equal(
      response.headers.get("cache-control"),
      "private, no-store",
      `${path} must not be cached`,
    );
  }
});

test("home renders the preserved marketing page", async () => {
  const response = await fetch(`${baseUrl}/`);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/html/);
  assert.match(html, /Bharath Reports/);
  assert.match(html, /Store your reports/);
  assert.doesNotMatch(response.headers.get("cache-control") ?? "", /private, no-store/);
});
