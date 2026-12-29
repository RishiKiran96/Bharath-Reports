// SPDX-License-Identifier: Apache-2.0
// Architecture source scans over the ACTIVE frontend graph only.
// Archived/baseline dirs (archive/, build/, worker/, db/, examples/, scripts/,
// tools/, original-copies/) are excluded by design and never scanned here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname, basename } from "node:path";

// Whole active lib tree (not only lib/api) plus the Next config file itself.
const ROOTS = ["app", join("components", "self-hosted"), "lib", "next.config.ts", "proxy.ts"];
const SKIP_DIRS = new Set(["node_modules", ".next"]);
const EXT_OK = new Set([".ts", ".tsx", ".css"]);

// The ONLY module allowed to touch browser storage, and only via literal
// `br-lang` getItem/setItem calls (greeting language en|te|kn).
const LANG_MODULE = join("lib", "preferences", "language.ts");

function* walk(entry) {
  let st;
  try {
    st = statSync(entry);
  } catch {
    return;
  }
  if (st.isFile()) {
    // File roots (next.config.ts itself) yield directly; the old dir-only
    // walk silently ignored them, leaving the config unscanned.
    if (EXT_OK.has(extname(entry))) yield entry;
    return;
  }
  if (!st.isDirectory()) return;
  if (SKIP_DIRS.has(basename(entry))) return;
  let entries;
  try {
    entries = readdirSync(entry);
  } catch {
    return;
  }
  for (const child of entries) {
    yield* walk(join(entry, child));
  }
}

function activeSources() {
  const files = [];
  for (const root of ROOTS) files.push(...walk(root));
  return files;
}

function readAll() {
  return activeSources().map((f) => ({ file: f, text: readFileSync(f, "utf8") }));
}

const CLOUD_BANNED =
  /@supabase|supabase-js|@vercel|wrangler|vinext|\bvite\b|drizzle-orm|drizzle-kit|@cloudflare/i;

function assertNoCloudImport(file, text) {
  assert.ok(!CLOUD_BANNED.test(text), `${file} references a banned cloud/build dependency`);
}

// Everything EXCEPT localStorage is banned everywhere (including LANG_MODULE).
const NON_LOCAL_PERSIST_BANNED =
  /sessionStorage|indexedDB|navigator\.serviceWorker|serviceWorker\.register|firebase|gtag|analytics|posthog|sentry/i;

function assertNoBroadPersistence(file, text) {
  if (file === LANG_MODULE) {
    // Narrow allowance: EXACTLY one reviewed getItem("br-lang") and one
    // reviewed setItem("br-lang", lang). Extra same-key call sites are
    // rejected, not silently stripped.
    const getCalls =
      text.match(
        /(?:window\s*\.\s*)?localStorage\s*\.\s*getItem\(\s*["']br-lang["']\s*\)/g,
      ) ?? [];
    const setCalls =
      text.match(
        /(?:window\s*\.\s*)?localStorage\s*\.\s*setItem\(\s*["']br-lang["']\s*,/g,
      ) ?? [];
    assert.equal(
      getCalls.length,
      1,
      `${file} must have exactly one literal br-lang getItem`,
    );
    assert.equal(
      setCalls.length,
      1,
      `${file} must have exactly one literal br-lang setItem`,
    );
    const stripped = text
      .replace(/(?:window\s*\.\s*)?localStorage\s*\.\s*getItem\(\s*["']br-lang["']\s*\)/g, "")
      .replace(/(?:window\s*\.\s*)?localStorage\s*\.\s*setItem\(\s*["']br-lang["']\s*,/g, "");
    // Every storage call in the module must use the literal br-lang key.
    for (const m of text.matchAll(/\.(getItem|setItem)\s*\(\s*([^,)]*)/g)) {
      assert.ok(
        /["']br-lang["']/.test(m[2]),
        `${file} storage call must use the literal br-lang key`,
      );
    }
    assert.ok(
      !NON_LOCAL_PERSIST_BANNED.test(stripped),
      `${file} uses banned persistence/analytics (only literal br-lang localStorage allowed)`,
    );
    assert.ok(
      !/localStorage/i.test(stripped),
      `${file} touches localStorage outside literal br-lang getItem/setItem`,
    );
    assert.ok(
      !/\.(getItem|setItem)\s*\(/.test(stripped),
      `${file} has a storage call outside literal br-lang`,
    );
    return;
  }
  const banned =
    /localStorage|sessionStorage|indexedDB|navigator\.serviceWorker|serviceWorker\.register|firebase|gtag|analytics|posthog|sentry/i;
  assert.ok(!banned.test(text), `${file} uses browser persistence/analytics`);
}

test("active graph has no cloud provider imports (Supabase/Vercel/Cloudflare/Wrangler/Drizzle/Vite)", () => {
  for (const { file, text } of readAll()) {
    assertNoCloudImport(file, text);
  }
});

test("active graph has no browser persistence, service workers, analytics or tokens in storage", () => {
  for (const { file, text } of readAll()) {
    assertNoBroadPersistence(file, text);
  }
});

test("records-view persists only via the language helper (br-lang)", () => {
  const page = readFileSync(join("app", "records", "records-view.tsx"), "utf8");
  assert.match(page, /lib\/preferences\/language/);
  assert.ok(
    !/localStorage|sessionStorage|indexedDB/i.test(page),
    "records-view must not touch browser storage directly",
  );
});

test("scanner covers the whole lib tree and next.config.ts itself", () => {
  const files = activeSources();
  assert.ok(
    files.includes("next.config.ts"),
    "next.config.ts itself must be scanned (file roots must not be ignored)",
  );
  assert.ok(
    files.includes(LANG_MODULE),
    "lib/preferences/language.ts must be scanned",
  );
  assert.ok(
    files.some((f) => f.startsWith(join("lib", "data"))),
    "lib/data must be scanned (whole lib tree, not only lib/api)",
  );
  assert.ok(
    files.some((f) => f.startsWith(join("lib", "api"))),
    "lib/api must still be scanned",
  );
});

test("persistence guard rejects fixtures (unrelated module, alternate key, token key)", () => {
  const other = join("components", "self-hosted", "Widget.tsx");
  // Storage in an unrelated module is rejected.
  assert.throws(() =>
    assertNoBroadPersistence(other, `window.localStorage.setItem("x", v);`),
  );
  // Alternate keys inside the language module are rejected.
  assert.throws(() =>
    assertNoBroadPersistence(LANG_MODULE, `localStorage.setItem("other-key", v);`),
  );
  // Token/session keys inside the language module are rejected.
  assert.throws(() =>
    assertNoBroadPersistence(
      LANG_MODULE,
      `localStorage.setItem("auth-token", t); localStorage.getItem("br-lang");`,
    ),
  );
  // sessionStorage is rejected even inside the language module.
  assert.throws(() =>
    assertNoBroadPersistence(
      LANG_MODULE,
      `sessionStorage.setItem("br-lang", v); localStorage.getItem("br-lang");`,
    ),
  );
  // A second same-key write site is rejected (exactly one reviewed setItem).
  assert.throws(() =>
    assertNoBroadPersistence(
      LANG_MODULE,
      `localStorage.getItem("br-lang"); localStorage.setItem("br-lang", a); localStorage.setItem("br-lang", b);`,
    ),
  );
  // A second same-key read site is rejected (exactly one reviewed getItem).
  assert.throws(() =>
    assertNoBroadPersistence(
      LANG_MODULE,
      `localStorage.getItem("br-lang"); localStorage.getItem("br-lang"); localStorage.setItem("br-lang", v);`,
    ),
  );
  // The two reviewed literal calls pass.
  assertNoBroadPersistence(
    LANG_MODULE,
    `const s = window.localStorage.getItem("br-lang");\nwindow.localStorage.setItem("br-lang", lang);`,
  );
});

test("cloud-import guard rejects a next.config.ts fixture with a banned import", () => {
  assert.throws(() =>
    assertNoCloudImport("next.config.ts", `import { createClient } from "@supabase/supabase-js";`),
  );
  assertNoCloudImport("next.config.ts", `import type { NextConfig } from "next";`);
});

test("no external origins in fetch/connect (same-origin API client only)", () => {
  const banned = /https?:\/\/(?!127\.0\.0\.1|localhost)[^\s"'`)]+/i;
  for (const { file, text } of readAll()) {
    if (file.endsWith("next.config.ts")) continue; // loopback rewrite target lives here, validated by its own guard
    // Allow the public homepage's two user-initiated source/license links only.
    // The literal anchor and noreferrer attribute distinguish these from API calls,
    // third-party resources and automatic network requests.
    const networkSource = file === join("app", "page.tsx")
      ? text.replace(/<a href="https:\/\/github\.com\/RishiKiran96\/Bharath-Reports(?:\/blob\/main\/LICENSE)?" rel="noreferrer">/g, "<a>")
      : text;
    assert.ok(!banned.test(networkSource), `${file} references an external URL`);
  }
});

test("client fetch wrapper always uses credentials same-origin and no-store", () => {
  const text = readFileSync(join("lib", "api", "client.ts"), "utf8");
  assert.match(text, /credentials:\s*"same-origin"/);
  assert.match(text, /cache:\s*"no-store"/);
});

test("OCR passes AbortSignal through and cancels on unmount (no stale writes)", () => {
  const ocr = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");
  // Signal is threaded from the run controller into the API extract call.
  assert.match(ocr, /extract\(base64,\s*mimeType,\s*signal\)/);
  // Unmount (logout/session reset/navigation) aborts the in-flight run.
  assert.match(ocr, /runRef\.current\?\.\s*abort\(\)/);
  // Late responses after cancel never write queue/draft state.
  assert.ok(ocr.includes("signal.aborted"), "OcrCard must guard state writes with signal.aborted");
});

test("OCR reads files automatically on selection and shows the PDF limit", () => {
  const ocr = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");
  // Selecting a file starts the queued run without a second button tap.
  assert.match(ocr, /void runQueueSignal\(\[\.\.\.prior,\s*\.\.\.items\]\)/);
  // The freshly queued items are not in state yet, so kind is passed
  // explicitly instead of looked up from the stale ocrQueue state.
  assert.match(ocr, /processItem\(id:\s*string,\s*kind:/);
  const processItemBody = ocr.slice(ocr.indexOf("async function processItem"), ocr.indexOf("async function onReadQueue"));
  assert.ok(!processItemBody.includes("ocrQueue"), "processItem must not rely on stale queue state for kind");
  // The upload menu states the PDF size/page limits before a file is chosen.
  assert.match(ocr, /ocr\.pdfLimitHint/);
  assert.match(ocr, /PDF_MAX_BYTES = 25 \* 1024 \* 1024/);
  const strings = readFileSync(join("lib", "i18n", "strings.ts"), "utf8");
  assert.ok(strings.includes("25 MB"), "PDF limit copy must state 25 MB");
  assert.ok(strings.includes("50 pages"), "PDF limit copy must state 50 pages");
});

test("OCR proxy timeout covers the bounded parser plus model request", () => {
  const proxy = readFileSync(join("ops", "self-hosted", "nginx-proxy-common.conf"), "utf8");
  const match = proxy.match(/proxy_read_timeout\s+(\d+)s;/);
  assert.ok(match, "nginx proxy template must set proxy_read_timeout");
  // Worst-case OCR request: 30s bounded PDF parse + 45s upstream model call.
  // The proxy timeout must exceed that sum or nginx cuts off slow multipage
  // PDFs that the API would otherwise still be processing.
  assert.ok(Number(match[1]) >= 90, `proxy_read_timeout ${match[1]}s must cover 30s parse + 45s model`);
});

test("OCR PDF limits agree across client, schema, body limit and nginx templates", () => {
  // A multipage PDF must survive EVERY layer: raising only one cap still
  // fails at the next (client -> nginx -> Fastify bodyLimit -> zod schema
  // -> decoded-byte cap in ocr.ts).
  const MiB = 1024 * 1024;
  const ocrApi = readFileSync(join("api", "src", "ocr.ts"), "utf8");
  const maxPdf = ocrApi.match(/OCR_MAX_PDF_BYTES = (\d+) \* 1024 \* 1024/);
  assert.ok(maxPdf, "ocr.ts must define OCR_MAX_PDF_BYTES");
  const pdfBytes = Number(maxPdf[1]) * MiB;
  assert.equal(pdfBytes, 25 * MiB, "server PDF cap must be 25 MiB");
  assert.match(ocrApi, /OCR_MAX_PDF_PAGES = 50/, "server page cap must be 50");
  assert.match(ocrApi, /OCR_PDF_TEXT_LIMIT = 24000/, "server text cap must be 24000 chars");

  const ocrCard = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");
  assert.ok(ocrCard.includes(`PDF_MAX_BYTES = ${pdfBytes / MiB} * 1024 * 1024`), "client PDF cap must mirror the server cap");

  const schemas = readFileSync(join("api", "src", "schemas.ts"), "utf8");
  const schemaMax = schemas.match(/imageBase64: z\.string\(\)\.min\(1\)\.max\(([\d_]+)\)/);
  assert.ok(schemaMax, "schemas.ts must cap imageBase64 length");
  const schemaChars = Number(schemaMax[1].replaceAll("_", ""));
  // base64 of a max-size PDF must fit the schema...
  assert.ok(schemaChars >= Math.ceil(pdfBytes / 3) * 4, "schema must fit base64 of a 25 MiB PDF");

  const appTs = readFileSync(join("api", "src", "app.ts"), "utf8");
  const bodyLimit = appTs.match(/OCR_BODY_LIMIT = (\d+) \* 1024 \* 1024/);
  assert.ok(bodyLimit, "app.ts must define OCR_BODY_LIMIT");
  const bodyBytes = Number(bodyLimit[1]) * MiB;
  // ...the JSON body (schema-sized base64 plus envelope) must fit bodyLimit...
  assert.ok(bodyBytes > schemaChars, "bodyLimit must exceed the schema cap plus JSON envelope");
  // ...and every nginx template must admit at least that body.
  for (const tpl of ["nginx-bharathreports-snippet.conf", "nginx-staging-localhost.conf"]) {
    const conf = readFileSync(join("ops", "self-hosted", tpl), "utf8");
    const m = conf.match(/location = \/api\/v1\/ocr\/extract \{[^}]*client_max_body_size (\d+)m;/s);
    assert.ok(m, `${tpl} must set a client_max_body_size for OCR`);
    assert.ok(Number(m[1]) * MiB >= bodyBytes, `${tpl} OCR body limit must cover the API bodyLimit`);
  }
});

test("OCR cleanup invalidates the run and gates post-unmount saves (source regression)", () => {
  const ocr = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");
  // Cleanup aborts the run AND bumps the run id, so a stale onReadQueue
  // finally can no longer setProcessing(false) after unmount. Source-order
  // assertion only — not browser proof.
  assert.match(ocr, /runRef\.current\?\.\s*abort\(\)/);
  assert.match(ocr, /runIdRef\.current\s*\+=\s*1;/);
  // Captured File objects are dropped so large photos can't linger in memory.
  // filesRef.current is captured into a local at effect setup, then cleared via
  // files.clear() in cleanup (avoids exhaustive-deps warning).
  assert.match(ocr, /const files\s*=\s*filesRef\.current;/);
  assert.match(ocr, /files\s*\.\s*clear\(\)/);
  assert.ok(!/filesRef\.current\s*\.\s*clear\(\)/.test(ocr), "OcrCard must clear the captured files, not filesRef.current");
  // mounted flag is re-armed on effect setup and cleared on cleanup, then
  // saveDraft's post-await success/catch/finally writes are gated on it.
  assert.match(ocr, /mountedRef\.current\s*=\s*true;/);
  assert.match(ocr, /mountedRef\.current\s*=\s*false;/);
  assert.match(ocr, /if\s*\(mountedRef\.current\)\s*setOcrDrafts/);
  assert.match(ocr, /if\s*\(!mountedRef\.current\)\s*return;/);
  assert.match(ocr, /if\s*\(mountedRef\.current\)\s*setSavingDraftId\(null\);/);
});

test("OCR drafts require deliberate confirmation (no silent fuzzy auto-accept)", () => {
  const ocr = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");
  // Guessed catalog mappings must not be silently accepted.
  assert.ok(!ocr.includes("closestCatalog"), "OcrCard must not fuzzy auto-accept catalog matches");
  // Drafts start unconfirmed and saving stays blocked until the user picks.
  assert.match(ocr, /testId:\s*""/);
  assert.ok(
    ocr.includes("!r.testId"),
    "OcrCard save must stay blocked until every result has a picked test",
  );
  // Lab-provided unit/range survive verbatim (no catalog overwrite).
  assert.ok(ocr.includes("r.unit"), "OcrCard must preserve the lab unit");
  assert.ok(ocr.includes("r.referenceRange"), "OcrCard must preserve the lab reference range");
});

test("OCR draft review stacks on mobile without widening the page (source regression)", () => {
  const css = readFileSync(join("app", "globals.css"), "utf8");
  const ocr = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");

  // Desktop keeps the wide review table; only the narrow layout drops it.
  assert.match(css, /\.draft-results \{ width: 100%; min-width: 480px;/);
  const mobileStart = css.indexOf("@media (max-width: 640px) {");
  assert.ok(mobileStart > css.indexOf(".draft-results {"), "mobile draft block must follow the desktop table rule");
  const mobile = css.slice(mobileStart);

  // Grids/cells must be able to shrink below their content instead of
  // pushing the page wider than a phone viewport.
  assert.match(css, /\.ocr-drafts \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /\.draft-card \{ min-width: 0;/);
  assert.match(css, /\.draft-grid \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /\.draft-grid > \* \{ min-width: 0; \}/);
  assert.match(css, /\.cell-input \{[^}]*min-width: 0;/);

  // Mobile: each extracted test row becomes a full-width stacked card
  // with a visible per-cell label, and the remove control stays in-row.
  assert.match(mobile, /\.draft-results, \.draft-results tbody \{ display: block; min-width: 0; \}/);
  assert.match(mobile, /\.draft-results-wrap \{ overflow-x: visible; \}/);
  assert.match(mobile, /\.draft-results tbody tr \{ display: block;/);
  assert.match(mobile, /\.draft-results tbody th\[scope="row"\], \.draft-results tbody td \{ display: block; width: 100%;/);
  assert.match(mobile, /content: attr\(data-label\)/);
  assert.match(mobile, /\.draft-results__remove-cell/);
  assert.ok(css.indexOf(".draft-results__remove-cell") > mobileStart, "remove-cell positioning must be mobile-only");

  // Labels reuse the existing column-heading copy per cell.
  for (const head of ["test", "value", "unit", "range"]) {
    assert.ok(ocr.includes(`t("ocr.draft.head.${head}")`), `draft cell label for ${head} must reuse its heading`);
    assert.ok(ocr.includes(`data-label={t("ocr.draft.head.${head}")}`), `draft ${head} cell must carry data-label`);
  }
  assert.ok(ocr.includes('className="draft-results__remove-cell"'), "remove cell must carry the mobile positioning hook");

  // Presentation-only change: editing and save wiring stays untouched.
  assert.match(ocr, /onChange=\{\(t2\) => onPickTest\(d\.id, i, t2\)\}/);
  assert.match(ocr, /onChange=\{\(e\) => updateDraftResult\(d\.id, i, \{ value: e\.target\.value \}\)\}/);
  assert.match(ocr, /onClick=\{\(\) => void saveDraft\(d\.id\)\}/);
});

test("consent version recorded as pilot-v1 with affirmative checkbox", () => {
  const page = readFileSync(join("app", "records", "records-view.tsx"), "utf8");
  assert.match(page, /version:\s*"pilot-v1"/);
  assert.match(page, /type="checkbox"/);
});

test("invite token is only sent in a request body, never in a URL", () => {
  const login = readFileSync(join("app", "login", "login-form.tsx"), "utf8");
  const client = readFileSync(join("lib", "api", "client.ts"), "utf8");
  assert.match(client, /json:\s*\{\s*phone,\s*inviteToken\s*\}/);
  for (const { text } of [{ text: login }, { text: client }]) {
    assert.ok(
      !/inviteToken\s*=|\?[^\n`]*inviteToken/.test(text),
      "invite token must never appear in a URL query",
    );
  }
});

test("logout resets epoch/aborts/clears state before the network call and then routes", () => {
  const page = readFileSync(join("app", "records", "records-view.tsx"), "utf8");
  const start = page.indexOf("const logout = useCallback(");
  const end = page.indexOf("}, [client, hardResetState, router]);", start);
  assert.ok(start !== -1 && end > start, "logout callback must be found");
  const body = page.slice(start, end);
  const idxEpoch = body.indexOf("sessionEpoch.current += 1");
  const idxAbortRead = body.indexOf("acRef.current?.abort()");
  const idxAbortOp = body.indexOf("opRef.current?.abort()");
  const idxReset = body.indexOf("hardResetState()");
  const idxNetwork = body.indexOf("client.logout(");
  const idxRoute = body.indexOf('router.replace("/login")');
  assert.ok(idxEpoch !== -1, "logout must bump the session epoch");
  // Synchronous local teardown happens BEFORE the network await…
  assert.ok(
    idxEpoch < idxNetwork && idxAbortRead < idxNetwork && idxAbortOp < idxNetwork && idxReset < idxNetwork,
    "logout must reset epoch/abort controllers/clear state before the network call",
  );
  // …and state is cleared before the best-effort redirect still runs.
  assert.ok(idxReset !== -1 && idxRoute > idxReset, "state must be cleared before redirect");
  // Logout runs on its OWN timeout signal (declared inside logout) so a hung
  // POST cannot strand the user on the wiped screen forever.
  assert.match(body, /await client\.logout\(\s*AbortSignal\.timeout\(/);
});
