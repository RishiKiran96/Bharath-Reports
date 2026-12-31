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

test("OCR auto-starts on file selection with uploading status and no manual Read action", () => {
  const ocr = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");
  // Selecting files kicks off processing immediately (onOcrFiles -> run).
  assert.match(ocr, /function onOcrFiles\(files: File\[\]\) \{[\s\S]*?void runQueueSignal\(/);
  // New items start idle (Waiting); the active item is patched to
  // uploading by processItem when its turn comes, so a batch does not
  // claim every file is uploading at once.
  assert.ok(ocr.includes('status: "idle", previewUrl'), "new items must start in idle/Waiting state");
  assert.ok(ocr.includes('patchItem(id, { status: "uploading"'), "active item must be patched to uploading during preparation");
  assert.ok(!ocr.includes('t("ocr.read")'), "manual Read button label must be gone");
  assert.ok(!ocr.includes("onReadQueue"), "manual read-queue handler must be gone");
  // Every status value must have an i18n label in EN/TE/KN, else the
  // thumbnail would render the raw key (t falls back key -> EN -> key).
  const strings = readFileSync(join("lib", "i18n", "strings.ts"), "utf8");
  for (const status of ["uploading", "reading", "done", "rejected", "error", "idle"]) {
    const key = `"ocr.status.${status}"`;
    assert.strictEqual(strings.split(key).length - 1, 3, `${key} must exist in EN/TE/KN`);
  }
  assert.ok(!strings.includes('"ocr.status.queued"'), "retired queued status must stay gone");
  // Status changes are announced once, via a persistent visually-hidden
  // live region mounted at section level from the first render (empty
  // when idle), so the first uploading transition is announced instead
  // of inserted with its text; the visible copy is aria-hidden so it is
  // not announced twice, and the note paragraph itself (which also
  // carries the privacy text) is not a live region. Thumbnails are not
  // live regions.
  assert.match(ocr, /<span className="visually-hidden" role="status">/);
  assert.match(ocr, /<strong aria-hidden="true">/);
  assert.ok(!ocr.includes('<p className="ocr-note" role="status">'), "privacy note must not be a live region");
  assert.ok(!ocr.includes('role={item.status === "uploading"'), "thumbnails must not be live regions");
  // A new run that supersedes an in-flight one returns the aborted run's
  // unowned uploading/reading items to idle (their stale finally is
  // run-id-gated and can never do it) instead of stranding them spinning;
  // the live run's own cleanup must likewise never reset items a newer
  // run has claimed (ownership is claimed before the old run is aborted).
  assert.match(ocr, /!ownedIds\.has\(it\.id\) && \(it\.status === "uploading" \|\| it\.status === "reading"\)/);
  assert.match(ocr, /activeRunIdsRef\.current = ownedIds;[\s\S]*?runRef\.current\?\.\s*abort\(\)/);
  assert.match(ocr, /ids\.includes\(it\.id\) && !ownedByNewerRun\.has\(it\.id\)/);
  // Uploading covers the whole preparation (magic check + base64), and an
  // abort mid-preparation cannot slip into extract() or a terminal status.
  // Signal-blind preparation awaits (and extract) are raced with the run
  // signal so Stop takes effect promptly instead of only once the read
  // settles; state updaters must not read the ownership ref lazily.
  assert.match(ocr, /throwIfAborted\(\);[\s\S]*?base64 = await raceWithAbort\(readRawBase64/);
  assert.match(ocr, /raceWithAbort\(startsWithPdfMagic\(file\), signal\)/);
  assert.match(ocr, /raceWithAbort\(loadImage\(file\), signal\)/);
  assert.match(ocr, /raceWithAbort\(extract\(base64, mimeType, signal\), signal\)/);
  assert.match(ocr, /const ownedByNewerRun = isLatestRun \? new Set<string>\(\) : new Set\(activeRunIdsRef\.current\)/);
  // retryItem must not optimistically claim uploading (processItem owns
  // that transition); Waiting items get a batch-level recovery control
  // once no run is in flight instead of being silently re-enqueued.
  assert.match(ocr, /function retryItem\(id: string\) \{[\s\S]*?patchItem\(id, \{ status: "idle"/);
  assert.ok(!/function retryItem\(id: string\) \{[\s\S]*?status: "uploading"/.test(ocr), "retryItem must not optimistically set uploading");
  assert.match(ocr, /t\("ocr\.retryWaiting"/);
  assert.match(ocr, /function retryWaitingItems\(\)/);
});

test("every ocr.* key used via t() exists in all dictionaries (no retired keys left)", () => {
  const strings = readFileSync(join("lib", "i18n", "strings.ts"), "utf8");
  const used = new Set();
  for (const { file, text } of readAll()) {
    if (file === join("lib", "i18n", "strings.ts")) continue;
    for (const m of text.matchAll(/t\(\s*["'](ocr\.[^"']+)["']/g)) used.add(m[1]);
    // Dynamic per-item status: t(`ocr.status.${item.status}`)
    if (text.includes("ocr.status.${")) {
      for (const s of ["uploading", "reading", "done", "rejected", "error", "idle"]) used.add(`ocr.status.${s}`);
    }
  }
  assert.ok(used.size > 0, "scan must find ocr.* t() usages");
  assert.ok(!used.has("ocr.read"), "retired ocr.read must have no remaining consumers");
  assert.ok(!used.has("ocr.status.queued"), "retired ocr.status.queued must have no remaining consumers");
  for (const key of used) {
    const quoted = `"${key}"`;
    assert.strictEqual(
      strings.split(quoted).length - 1,
      3,
      `${quoted} must exist in EN/TE/KN dictionaries`,
    );
  }
});

test("OCR cleanup invalidates the run and gates post-unmount saves (source regression)", () => {
  const ocr = readFileSync(join("components", "self-hosted", "OcrCard.tsx"), "utf8");
  // Cleanup aborts the run AND bumps the run id, so a stale run finally
  // can no longer setProcessing(false) after unmount. Source-order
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
  // Drafts start unconfirmed; catalog-matching names stay blocked until the
  // user picks, while names with no catalog entry are red-highlighted and
  // resolved via add-anyway-or-skip instead of blocking the whole save.
  assert.match(ocr, /testId:\s*""/);
  // Save decisions delegate to the shared partition-first helpers, which
  // reject unconfirmed rows — the records page applies the same boundary.
  const saveHelpers = readFileSync(join("components", "self-hosted", "report-save.ts"), "utf8");
  const recordsView = readFileSync(join("app", "records", "records-view.tsx"), "utf8");
  const addForm = readFileSync(join("components", "self-hosted", "AddReportForm.tsx"), "utf8");
  assert.ok(
    ocr.includes("planNonStandardSave") && ocr.includes("resolveNonStandardSave") &&
      saveHelpers.includes("unconfirmed.length > 0"),
    "OcrCard save must stay blocked for unconfirmed (catalog-matching but unpicked) results",
  );
  assert.ok(
    addForm.includes("planNonStandardSave") && addForm.includes("resolveNonStandardSave") &&
      recordsView.includes("resolveReportSave") && saveHelpers.includes("partitionResults(results).unconfirmed.length > 0"),
    "AddReportForm and the records-page boundary must partition first and reject unconfirmed rows",
  );
  assert.ok(
    ocr.includes("NonStandardTestsDialog") && ocr.includes("isNonStandardTest"),
    "OcrCard must red-highlight non-standard tests and offer add-anyway-or-skip",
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
