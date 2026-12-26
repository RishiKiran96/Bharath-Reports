// SPDX-License-Identifier: Apache-2.0
// PW1 PWA-shell architecture test.
//
// Proves, from source, that the project ships a SAFE, installable PWA shell:
//   1. A standards-compliant web app manifest exists, is valid JSON, and its
//      start_url is a non-sensitive route (the public /login shell), never an
//      authenticated or medical route.
//   2. The manifest is honest: its name/description contain no misleading
//      medical claims, and every icon it references actually exists on disk.
//   3. The root layout links the manifest and exposes a theme color / apple
//      web-app metadata.
//   4. NO service worker, runtime cache, Workbox, or next-pwa exists anywhere
//      in application code or dependencies. Caching public/static assets would
//      risk persisting medical data, so the shell is deliberately offline-
//      incapable by design.
//   5. No forbidden browser persistence (Cache API, navigator.storage,
//      serviceWorker registration) is introduced.
//
// This is intentionally binary and source-level: it fails the build on a
// boundary violation, never on feature absence.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const ROOT = decodeURIComponent(new URL("../..", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const APP_DIR = join(ROOT, "app");
const LIB_DIR = join(ROOT, "lib");
const COMPONENTS_DIR = join(ROOT, "components");
const PUBLIC_DIR = join(ROOT, "public");
const MANIFEST_PATH = join(PUBLIC_DIR, "manifest.webmanifest");

const SERVICE_WORKER_NAMES = [
  "sw.js",
  "service-worker.js",
  "serviceworker.js",
  "worker.js",
];

// Dependency package names that would introduce runtime caching / SW tooling.
const RUNTIME_CACHE_PACKAGES = ["next-pwa", "@ducanh2912/next-pwa", "workbox", "serwist", "@serwist/next"];

function walk(dir, acc = []) {
  if (!exists(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      walk(full, acc);
    } else {
      acc.push(full);
    }
  }
  return acc;
}

function exists(path) {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
}

const sourceFiles = [
  ...walk(APP_DIR),
  ...walk(LIB_DIR),
  ...walk(COMPONENTS_DIR),
].filter((f) => /\.(ts|tsx|mjs|js|jsx)$/.test(f));

const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");

// Non-sensitive start routes the manifest may point to. Anything under the
// authenticated (app) group, medical routes, or API/export surfaces is banned.
const ALLOWED_START_PREFIXES = ["/login", "/", "/start"];

// ---------------------------------------------------------------------------
test("a valid web app manifest exists at public/manifest.webmanifest", () => {
  assert.ok(existsSync(MANIFEST_PATH), "manifest.webmanifest is missing from public/");
  let manifest;
  assert.doesNotThrow(() => {
    manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  }, "manifest.webmanifest must be valid JSON");
  return manifest;
});

test("manifest start_url is a non-sensitive public shell route", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const startUrl = manifest.start_url ?? "";
  assert.ok(
    ALLOWED_START_PREFIXES.some((p) => startUrl === p || startUrl.startsWith(p + "?") || startUrl.startsWith(p + "#")),
    `start_url "${startUrl}" must be a non-sensitive public shell route`
  );
  assert.ok(
    !/\/app\b|dashboard|export|people|search|settings|api\//.test(startUrl),
    `start_url "${startUrl}" must never be an authenticated or medical route`
  );
});

test("manifest carries required name, display, color, and icon fields", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  assert.ok(manifest.name && typeof manifest.name === "string");
  assert.ok(manifest.short_name && typeof manifest.short_name === "string");
  assert.equal(typeof manifest.display, "string");
  assert.ok(manifest.theme_color && typeof manifest.theme_color === "string");
  assert.ok(manifest.background_color && typeof manifest.background_color === "string");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, "manifest must declare icons");
});

test("manifest contains no misleading medical claims", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const text = [manifest.name, manifest.short_name, manifest.description ?? ""]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  for (const claim of ["diagnos", "treat", "cure", "medical advice", "doctor approved", "healthcare provider"]) {
    assert.ok(!text.includes(claim), `manifest must not claim: ${claim}`);
  }
});

test("every manifest icon file exists and is a supported type", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const supported = ["image/png", "image/svg+xml", "image/webp", "image/avif"];
  for (const icon of manifest.icons) {
    assert.ok(supported.includes(icon.type), `unsupported icon type ${icon.type}`);
    const file = join(PUBLIC_DIR, icon.src.replace(/^\//, ""));
    assert.ok(existsSync(file), `manifest icon missing: ${icon.src}`);
  }
});

test("manifest supplies square raster icons for launchers and iOS", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  for (const expected of [
    ["/icons/icon-192.png", "192x192", "any"],
    ["/icons/icon-512.png", "512x512", "any"],
    ["/icons/maskable-512.png", "512x512", "maskable"],
  ]) {
    assert.ok(
      manifest.icons.some((icon) => icon.src === expected[0] && icon.sizes === expected[1] && icon.purpose === expected[2]),
      `missing required raster icon ${expected[0]}`
    );
  }
  assert.ok(existsSync(join(PUBLIC_DIR, "icons", "apple-touch-icon.png")), "apple touch icon is missing");
});

test("root layout links the manifest and exposes PWA metadata", () => {
  const layout = readFileSync(join(APP_DIR, "layout.tsx"), "utf8");
  assert.match(layout, /manifest:\s*["']\/manifest\.webmanifest["']/, "root layout must link the manifest");
  assert.match(layout, /appleWebApp/, "root layout must expose apple web-app metadata");
});

test("no service worker file exists anywhere in the application", () => {
  // Scan only source and public paths that Next can ship. The gitignored
  // .upstream/ tree contains pinned donor references, not application code.
  const allFiles = [
    ...walk(APP_DIR),
    ...walk(LIB_DIR),
    ...walk(COMPONENTS_DIR),
    ...walk(PUBLIC_DIR),
  ];
  const offenders = allFiles.filter((f) => {
    const name = f.split(/[\\/]/).pop() ?? "";
    return SERVICE_WORKER_NAMES.includes(name);
  });
  assert.deepEqual(offenders.map(rel), [], "service worker files are forbidden");
});

test("no service-worker registration or runtime cache tooling in application code", () => {
  const offenders = [];
  for (const f of sourceFiles) {
    const src = readFileSync(f, "utf8");
    const lower = src.toLowerCase();
    if (
      /serviceworker/.test(lower) ||
      /navigator\.serviceworker/.test(lower) ||
      /\.register\s*\(\s*["']?\/(sw|service-worker)/.test(src)
    ) {
      offenders.push(`${rel(f)} (service worker registration)`);
    }
  }
  assert.deepEqual(offenders, [], "service-worker registration is forbidden");
});

test("no runtime-cache browser APIs or StorageManager usage in application code", () => {
  const offenders = [];
  // Persistence surfaces that would enable offline caching of medical data.
  // Match actual APIs instead of prose/comments that mention cache storage.
  const banned = [
    ["Cache API", /\bcaches\s*\.\s*(?:open|match|keys|delete|has)\s*\(/],
    ["StorageManager", /\bnavigator\s*\.\s*storage\b/],
    ["StorageManager.persist", /\bstorage\s*\.\s*persist\s*\(/],
    ["serviceWorker", /\bnavigator\s*\.\s*serviceWorker\b/],
  ];
  for (const f of sourceFiles) {
    const relPath = rel(f);
    const src = readFileSync(f, "utf8");
    for (const [name, expression] of banned) {
      if (expression.test(src)) offenders.push(`${relPath} (${name})`);
    }
  }
  assert.deepEqual(offenders, [], "runtime-cache browser persistence is forbidden");
});

test("no next-pwa / Workbox / runtime-cache dependency is declared", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const all = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const offenders = RUNTIME_CACHE_PACKAGES.filter((p) => Object.prototype.hasOwnProperty.call(all, p));
  assert.deepEqual(offenders, [], "runtime-cache packages must not be added");
});
