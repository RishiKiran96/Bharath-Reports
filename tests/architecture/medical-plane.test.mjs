// SPDX-License-Identifier: Apache-2.0
// Binary medical-plane architecture test (Gate A3 / threat T0 foundation).
//
// Proves, from source, the required boundary:
//   1. No medical Supabase access in Vercel server code (Server Components,
//      route handlers, middleware, Server Actions). The authenticated app is
//      client-rendered; medical reads/writes happen only from "use client"
//      modules talking to Supabase directly.
//   2. No "use server" directives anywhere (no Server Actions at all).
//   3. The only Vercel API route is the sanitized /api/health check.
//   4. No service-role key identifier exists in app code.
//   5. No medical data persistence in browser storage (localStorage /
//      sessionStorage / IndexedDB), except the single non-medical language
//      preference key.
//   6. Authenticated app-shell responses are no-store in next.config.
//
// This test is deliberately binary and source-level: it fails the build on
// boundary violations, never on feature absence.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const ROOT = decodeURIComponent(new URL("../..", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const APP_DIR = join(ROOT, "app");
const LIB_DIR = join(ROOT, "lib");
const COMPONENTS_DIR = join(ROOT, "components");
const MEDICAL_TABLES = [
  "reports",
  "report_results",
  "medications",
  "conditions",
  "allergies",
  "consents",
  "persons",
  "audit_events",
];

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

function isClientModule(source) {
  // A client directive must be the first executable statement. Intentionally
  // fail closed for a license/comment preamble rather than accepting a quoted
  // "use client" string in a comment and skipping a server-boundary check.
  return /^\s*['"]use client['"]\s*;?\s*(?:\r?\n|$)/.test(source);
}

const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");

// ---------------------------------------------------------------------------
test("no Server Actions exist anywhere in the app", () => {
  const offenders = sourceFiles.filter((f) => {
    const src = readFileSync(f, "utf8");
    return /^\s*['"]use server['"]/m.test(src);
  });
  assert.deepEqual(
    offenders.map(rel),
    [],
    "found 'use server' directives; medical data must never traverse Server Actions"
  );
});

test("only the sanitized /api/health route exists", () => {
  const apiDir = join(APP_DIR, "api");
  const routes = [];
  if (exists(apiDir)) {
    for (const entry of readdirSync(apiDir)) {
      if (statSync(join(apiDir, entry)).isDirectory()) routes.push(entry);
      else routes.push(entry.replace(/\.(ts|js)$/, ""));
    }
  }
  assert.deepEqual(routes, ["health"], "unexpected Vercel API routes found");
});

test("no Supabase client import in server-rendered app files", () => {
  const offenders = [];
  for (const f of sourceFiles) {
    if (!f.startsWith(APP_DIR)) continue;
    const src = readFileSync(f, "utf8");
    if (isClientModule(src)) continue;
    if (/(@supabase\/supabase-js|lib\/supabase|@\/lib\/supabase)/.test(src)) {
      offenders.push(rel(f));
    }
  }
  assert.deepEqual(
    offenders,
    [],
    "server-rendered app files must never import the Supabase client"
  );
});

test("no medical Supabase or data-layer import in server consumers", () => {
  const offenders = [];
  for (const f of sourceFiles) {
    // Server surfaces are app/(public|auth|app) and components. lib/ is the
    // browser-only data layer itself and legitimately imports the client.
    if (!f.startsWith(APP_DIR) && !f.startsWith(COMPONENTS_DIR)) continue;
    const src = readFileSync(f, "utf8");
    if (isClientModule(src)) continue;
    // Server files may never reach the browser data layer or medical queries.
    if (/(@supabase\/supabase-js|lib\/data|@\/lib\/data|lib\/supabase|@\/lib\/supabase)/.test(src)) {
      offenders.push(rel(f));
    }
  }
  assert.deepEqual(offenders, [], "server files must not import Supabase or the medical data layer");
});

test("no service-role key reference in application code", () => {
  const offenders = sourceFiles.filter((f) => {
    const src = readFileSync(f, "utf8");
    return /SERVICE[_ -]?ROLE/i.test(src);
  });
  assert.deepEqual(
    offenders.map(rel),
    [],
    "service-role key references are forbidden in application code"
  );
});

test("medical tables never appear in API routes", () => {
  const apiDir = join(APP_DIR, "api");
  if (!exists(apiDir)) return;
  const offenders = [];
  for (const f of walk(apiDir)) {
    if (!/\.(ts|js|mjs)$/.test(f)) continue;
    const src = readFileSync(f, "utf8");
    for (const table of MEDICAL_TABLES) {
      if (new RegExp(`\\.from\\s*\\(\\s*['"]${table}['"]`).test(src) || new RegExp(`['"]${table}['"]`).test(src)) {
        offenders.push(`${rel(f)} (${table})`);
      }
    }
  }
  assert.deepEqual(offenders, [], "medical tables must not be referenced from Vercel API routes");
});

test("browser persistence is banned except the language preference key", () => {
  const offenders = [];
  // The Cache API is in scope too: a PWA runtime cache would persist medical
  // data. Match API calls rather than prose/comments that happen to say "cache".
  // Service-worker registration is covered separately in pwa-shell.test.
  const banned = [
    ["localStorage", /\blocalStorage\b/],
    ["sessionStorage", /\bsessionStorage\b/],
    ["indexedDB", /\bindexedDB\b/],
    ["Cache API", /\bcaches\s*\.\s*(?:open|match|keys|delete|has)\s*\(/],
  ];
  for (const f of sourceFiles) {
    const relPath = rel(f);
    // Allowed storage users: the i18n language preference and the Supabase
    // Auth session-token store (not medical data, by explicit design).
    if (
      relPath.endsWith("components/ui/LanguageSwitcher.tsx") ||
      relPath.endsWith("lib/i18n/config.ts") ||
      relPath.endsWith("lib/supabase/browser.ts")
    ) {
      continue;
    }
    const src = readFileSync(f, "utf8");
    for (const [name, expression] of banned) {
      if (expression.test(src)) offenders.push(`${relPath} (${name})`);
    }
  }
  assert.deepEqual(offenders, [], "browser persistence of medical data is forbidden");
});

test("every private URL route has an explicit no-store rule", () => {
  const config = readFileSync(join(ROOT, "next.config.ts"), "utf8");
  assert.match(config, /private, no-store/, "no-store cache header missing");
  for (const route of [
    "/dashboard/:path*",
    "/people/:path*",
    "/search/:path*",
    "/settings/:path*",
    "/export/:path*",
    "/help/:path*",
    "/onboarding/:path*",
    "/login/:path*",
    "/start/:path*",
  ]) {
    assert.ok(config.includes(route), `no-store rule missing for ${route}`);
  }
});

test("every module under app/(app) that imports the data layer is a client component", () => {
  const appGroup = join(APP_DIR, "(app)");
  if (!exists(appGroup)) return;
  const offenders = [];
  for (const f of walk(appGroup)) {
    if (!/\.(ts|tsx)$/.test(f)) continue;
    const src = readFileSync(f, "utf8");
    if (/(lib\/data|@\/lib\/data|lib\/supabase|@\/lib\/supabase)/.test(src) && !isClientModule(src)) {
      offenders.push(rel(f));
    }
  }
  assert.deepEqual(offenders, [], "data-layer consumers under app/(app) must be client components");
});

test("landing page remains in a public route group", () => {
  const landing = join(APP_DIR, "(public)", "page.tsx");
  assert.ok(exists(landing), "landing page must live at app/(public)/page.tsx");
});
