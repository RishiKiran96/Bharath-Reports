// R6 fresh-build browser acceptance for the self-hosted Bharath Reports UI.
// Standalone (NOT *.test.mjs so `npm test` never runs it). Starts its OWN Next
// server child on 127.0.0.1:14301 via process.execPath + next start, mocks ALL
// /api/v1 traffic browser-side (fail-closed), and drives Microsoft Edge
// (playwright-core from .agent-runs/browser-tools). No secrets, no real API.
//   node tests/self-hosted/browser-acceptance.mjs
// Writes .agent-runs/browser-smoke/R6/** screenshots + .agent-runs/waves/R6-report.md
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const require = createRequire(join(process.cwd(), ".agent-runs", "browser-tools", "package.json"));
const { chromium } = require("playwright-core");

const ROOT = process.cwd();
const ORIGIN = "http://127.0.0.1:14301";
const PORT = 14301;
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const SHOTS = join(ROOT, ".agent-runs", "browser-smoke", "R6");
const LOG = join(ROOT, ".agent-runs", "waves", "R6-browser.log");
const REPORT = join(ROOT, ".agent-runs", "waves", "R6-report.md");
const WAIT = 12000;
const ONLY = process.env.R6_ONLY ?? "";

mkdirSync(SHOTS, { recursive: true });

const logLines = [];
const log = (msg) => {
  logLines.push(msg);
  console.log(msg);
};
const reportLines = [];

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (~c) >>> 0;
}
function pngChunk(type, data) {
  const t = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function mkPng(width, height) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const rows = [];
  for (let y = 0; y < height; y++) {
    rows.push(Buffer.from([0]));
    for (let x = 0; x < width; x++) {
      const bar = Math.floor(x / 40) % 2;
      if (bar === 0) rows.push(Buffer.from([252, 252, 255]));
      else rows.push(Buffer.from([225, 230, 250]));
    }
  }
  const idat = deflateSync(Buffer.concat(rows), { level: 9 });
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

const SELF_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const SELF = {
  id: SELF_ID,
  displayName: "Test Person",
  dateOfBirth: "1990-05-15",
  relationship: "self",
  createdAt: "2026-01-10T00:00:00.000Z",
};
const todayUtc = () => new Date().toISOString().slice(0, 10);

function rep(idSuffix, personId, title, reportDate, results, over = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(idSuffix).padStart(12, "0")}`,
    personId,
    title,
    reportDate,
    labName: over.labName ?? "Synthetic Labs",
    notes: over.notes ?? null,
    results,
    createdAt: `${reportDate}T09:00:00.000Z`,
  };
}

function scenario(opts = {}) {
  const self = opts.self === undefined ? SELF : opts.self;
  const people = self ? [self] : [];
  return {
    authed: opts.authed === undefined ? true : opts.authed,
    self,
    people,
    reports: opts.reports ? [...opts.reports] : [],
    extract: opts.extract ?? "report",
    parks: { extract: null, logout: null },
    counters: { create: 0, delete: 0, export: 0, ocr: 0, session: 0, logout: 0, otpReq: 0, otpVerify: 0, profile: 0 },
    captures: { reportPosts: [], deleteIds: [], ocrPosts: [], exports: 0, logoutBody: null },
    events: [],
    okSet: new Set(),
  };
}

function installRoutes(page, ctx) {
  const okHeaders = { "cache-control": "no-store", "content-type": "application/json" };
  const fulfill = async (route, status, payload, extraHeaders = {}) => {
    try {
      await route.fulfill({
        status,
        headers: { ...okHeaders, ...extraHeaders },
        body: status === 204 || payload == null ? "" : JSON.stringify(payload),
      });
      ctx.okSet.add(route.request().url());
    } catch (e) {
      ctx.events.push({ t: "fulfill-error", err: String(e && e.message ? e.message : e) });
    }
  };

  const gateWait = async (route, key) => {
    const gate = ctx.parks[key];
    if (!gate) return false;
    gate.called = true;
    // Block until the test resolves the park, then fall through so the normal
    // handler still counts + fulfills the (late) response.
    await new Promise((resolve) => gate.resolveFns.push(resolve));
    return false;
  };

  const handle = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const m = req.method();
    let body = null;
    const raw = req.postData();
    if (raw) {
      try { body = JSON.parse(raw); } catch { body = {}; }
    }

    if (m === "POST" && p.endsWith("/api/v1/auth/logout")) {
      if (await gateWait(route, "logout")) return;
      ctx.authed = false;
      ctx.counters.logout += 1;
      ctx.captures.logoutBody = body;
      return fulfill(route, 204);
    }
    if (m === "POST" && p.endsWith("/api/v1/ocr/extract")) {
      if (await gateWait(route, "extract")) return;
      ctx.counters.ocr += 1;
      ctx.captures.ocrPosts.push(body ?? {});
      const out = ctx.extract === "report"
        ? {
            report: {
              title: "Haemoglobin (Hb)",
              reportDate: null,
              labName: "City Diagnostics Lab",
              results: [{ testName: "Haemoglobin (Hb)", value: "13.2", unit: "g/dL", referenceRange: "12.0–15.5" }],
            },
            rejected: false,
          }
        : { report: null, rejected: true };
      return fulfill(route, 200, out, { "x-ocr-image-storage": "none" });
    }
    if (p.endsWith("/api/v1/session")) {
      ctx.counters.session += 1;
      if (!ctx.authed) return fulfill(route, 401, { error: { code: "no_session", message: "no session" } });
      return fulfill(route, 200, { user: { id: "u-" + SELF_ID } });
    }
    if (m === "POST" && p.endsWith("/api/v1/auth/otp/request")) {
      ctx.counters.otpReq += 1;
      return fulfill(route, 202, { accepted: true, challengeId: "ch-00000000-0000-4000-8000-000000000001" });
    }
    if (m === "POST" && p.endsWith("/api/v1/auth/otp/verify")) {
      ctx.counters.otpVerify += 1;
      ctx.authed = true;
      return fulfill(route, 200, { user: { id: "u-" + SELF_ID }, csrfProtected: true });
    }
    if (p.endsWith("/api/v1/export")) {
      ctx.counters.export += 1;
      ctx.captures.exports += 1;
      return fulfill(route, 200, {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        people: ctx.people,
        reports: ctx.reports,
      });
    }
    if (m === "GET" && p.endsWith("/api/v1/people")) {
      return fulfill(route, 200, { people: ctx.people });
    }
    if (m === "POST" && p.endsWith("/api/v1/people")) {
      ctx.counters.profile += 1;
      ctx.self = {
        id: SELF_ID,
        displayName: body?.displayName ?? "Test Person",
        dateOfBirth: body?.dateOfBirth ?? null,
        relationship: "self",
        createdAt: new Date().toISOString(),
      };
      ctx.people = [ctx.self];
      return fulfill(route, 201, { person: ctx.self });
    }
    const listM = p.match(/\/api\/v1\/people\/([^/]+)\/reports$/);
    if (listM) {
      if (m === "GET") {
        const mine = listM[1] === (ctx.self?.id ?? "") ? ctx.reports : [];
        return fulfill(route, 200, { reports: mine });
      }
      if (m === "POST") {
        ctx.counters.create += 1;
        ctx.captures.reportPosts.push(body ?? {});
        const report = {
          id: `00000000-0000-4000-8000-${String(200 + ctx.counters.create).padStart(12, "0")}`,
          personId: listM[1],
          title: body?.title ?? "",
          reportDate: body?.reportDate ?? todayUtc(),
          labName: body?.labName ?? null,
          notes: body?.notes ?? null,
          results: body?.results ?? [],
          createdAt: new Date().toISOString(),
        };
        ctx.reports.unshift(report);
        return fulfill(route, 201, { report });
      }
    }
    const delM = p.match(/\/api\/v1\/people\/([^/]+)\/reports\/([^/]+)$/);
    if (delM && m === "DELETE") {
      ctx.counters.delete += 1;
      ctx.captures.deleteIds.push(delM[2]);
      ctx.reports = ctx.reports.filter((r) => r.id !== delM[2]);
      return fulfill(route, 204);
    }
    ctx.events.push({ t: "unexpected-api", method: m, path: p });
    return fulfill(route, 500, { error: { code: "unexpected", message: "unexpected mocked endpoint" } });
  };

  page.route(`${ORIGIN}/api/v1/**`, handle);
  page.route("**/*", async (route) => {
    const u = route.request().url();
    let origin = "";
    try { origin = new URL(u).origin; } catch { origin = u; }
    if (u.startsWith("http") && origin !== ORIGIN) {
      ctx.events.push({ t: "blocked-foreign", url: u });
      try { await route.abort("blockedbyclient"); } catch { /* already handled */ }
      return;
    }
    try { await route.fallback(); } catch { /* already handled */ }
  });
}

function watch(page, ctx) {
  const problems = [];
  page.on("pageerror", (e) => problems.push({ t: "pageerror", msg: String((e && e.stack) || e) }));
  page.on("console", (m) => {
    if (m.type() === "error") {
      const txt = m.text();
      if (/net::|Failed to load resource/i.test(txt)) return;
      problems.push({ t: "console", msg: txt });
    }
  });
  page.on("requestfailed", (r) => {
    // Next router aborting its own `_rsc` fetches during client-side
    // navigation is expected noise, not an app error.
    if (r.url().includes("_rsc")) return;
    const reason = r.failure()?.errorText ?? "unknown";
    // Chromium can report net::ERR_ABORTED for a request that was already
    // fulfilled by the mock (observed on DELETE 204). If the reply was truly
    // delivered (okSet) the operation succeeded, so this is not an app error.
    if (ctx.okSet.has(r.url()) && reason.includes("net::ERR_ABORTED")) return;
    problems.push({ t: "requestfailed", msg: `${r.url()} :: ${reason}` });
  });
  page.on("response", (res) => {
    const u = new URL(res.url());
    if (res.request().isNavigationRequest() && (u.pathname === "/login" || u.pathname === "/records")) {
      ctx.navHeaders = ctx.navHeaders ?? {};
      ctx.navHeaders[u.pathname] = { ...(ctx.navHeaders[u.pathname] ?? {}), ...res.headers() };
    }
  });
  return problems;
}

async function loginViaUi(page, phone = "9876543210", invite = "INV-R6", code = "123456") {
  await page.locator("#phone").fill(phone);
  await page.locator("#invite").fill(invite);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#otp").waitFor({ state: "visible", timeout: WAIT });
  await page.locator("#otp").fill(code);
  await page.getByRole("button", { name: "Verify and continue" }).click();
}

async function expectOverflowNone(page, label) {
  const m = await page.evaluate(() => {
    const cw = document.documentElement.clientWidth;
    const sw = document.documentElement.scrollWidth;
    const isClipped = (el) => {
      let n = el.parentElement;
      while (n && n !== document.documentElement && n !== document.body) {
        const ox = getComputedStyle(n).overflowX;
        if (ox === "auto" || ox === "hidden" || ox === "clip" || ox === "scroll") return true;
        n = n.parentElement;
      }
      return false;
    };
    const propagate = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if ((r.right > cw + 1 || r.left < -1) && !isClipped(el)) {
        propagate.push({
          tag: el.tagName.toLowerCase(),
          cls: typeof el.className === "string" ? el.className.slice(0, 90) : "",
          txt: (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60),
          l: Math.round(r.left),
          r: Math.round(r.right),
          w: Math.round(r.width),
        });
      }
    }
    propagate.sort((a, b) => b.r - a.r);
    const snap = [];
    for (const sel of [".shell", ".app-card", ".app-card--wide", ".reports", ".reports-toolbar", ".reports-search", ".reports-table-wrap", ".reports-table", ".app-nav", ".nav-edge__actions", ".app-page", "main"]) {
      const el = document.querySelector(sel);
      if (el) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        snap.push({ sel, l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), sw: el.scrollWidth, cw: el.clientWidth, ox: cs.overflowX, minw: cs.minWidth });
      }
    }
    return { sw, cw, count: propagate.length, wide: propagate.slice(0, 12), snap };
  });
  if (m.count > 0) {
    throw new Error(`document horizontal overflow ${label}: content escapes to ${m.wide.map((w) => `${w.cls || w.tag}→${w.r}`).join(",")} (doc scrollWidth ${m.sw}>${m.cw}); snap=${JSON.stringify(m.snap)}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT: ${msg}`);
}

async function run() {
  const gateFile = join(ROOT, ".agent-runs", "waves", "R6-build.done");
  if (!existsSync(gateFile)) throw new Error("R6-build.done missing — wait for lead build to finish");
  const gateVal = readFileSync(gateFile, "utf8").trim();
  if (gateVal !== "0") throw new Error(`R6-build.done != 0 (got ${gateVal}) — aborting before browser`);

  log(`[r6] build gate ok (${gateVal}); starting own Next server on ${ORIGIN}`);
  const server = spawn(
    process.execPath,
    [join(ROOT, "node_modules", "next", "dist", "bin", "next"), "start", "--hostname", "127.0.0.1", "--port", String(PORT)],
    { cwd: ROOT, env: { ...process.env, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"] },
  );
  let serverOut = "";
  server.stdout.on("data", (d) => { serverOut += String(d); });
  server.stderr.on("data", (d) => { serverOut += String(d); });

  const waitServer = async () => {
    const t0 = Date.now();
    for (;;) {
      if (server.exitCode != null) throw new Error(`server exited early (${server.exitCode}): ${serverOut}`);
      try {
        const res = await fetch(`${ORIGIN}/login`, { signal: AbortSignal.timeout(1500) });
        if (res.ok) return;
      } catch { /* not ready */ }
      if (Date.now() - t0 > 60000) throw new Error(`server did not become ready: ${serverOut.slice(-2000)}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  };

  let browser;
  const failures = [];
  const screenshot = async (page, name) => {
    const file = join(SHOTS, `${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    reportLines.push(`screenshot:${name} -> .agent-runs/browser-smoke/R6/${name}.png`);
  };

  try {
    await waitServer();
    log("[r6] server ready");
    browser = await chromium.launch({ executablePath: EDGE, headless: true });

    // ---- Acceptance 1 -----------------------------------------------------
    const ctx1 = scenario({ authed: false, self: null, extract: "report" });
    ctx1.authed = false;
    ctx1.self = null;
    ctx1.people = [];
    ctx1.navHeaders = {};
    const page1 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const p1 = watch(page1, ctx1);
    installRoutes(page1, ctx1);
    reportLines.push("A1 start: unauth redirect + no-store + login mock shapes");

    await page1.goto(`${ORIGIN}/login`, { waitUntil: "load" });
    assert((ctx1.navHeaders["/login"]?.["cache-control"] ?? "").includes("no-store"), "/login must be private,no-store");
    await page1.locator(".auth-card__title").waitFor({ state: "visible" });
    assert((await page1.locator(".auth-card__title").textContent())?.includes("Sign in"), "login heading visible");
    await page1.goto(`${ORIGIN}/records`, { waitUntil: "load" });
    assert((ctx1.navHeaders["/records"]?.["cache-control"] ?? "").includes("no-store"), "/records must be private,no-store");
    await page1.waitForURL("**/login", { timeout: WAIT });
    reportLines.push("A1 unauth /records redirected to /login (401 -> router.replace)");
    await page1.locator(".auth-card__title").waitFor({ state: "visible" });
    await screenshot(page1, "r6-01-login");

    await loginViaUi(page1);
    await page1.waitForURL("**/records", { timeout: WAIT });
    await page1.getByText("Create your profile").waitFor({ state: "visible", timeout: WAIT });
    assert(ctx1.counters.session >= 1, "getSession hit (valid contract shape) on /records load");
    assert(ctx1.counters.otpReq === 1 && ctx1.counters.otpVerify === 1, "otp request + verify mocked once each");

    await page1.locator("#displayName").fill("Test Person");
    await page1.locator("#dob").fill("1990-05-15");
    await page1.locator("#consent").check();
    await page1.getByRole("button", { name: "Create profile" }).click();
    await page1.getByText(/^Hi, Test Person!$/).waitFor({ state: "visible", timeout: WAIT });
    assert(ctx1.counters.profile === 1, "POST /people profile created via mock (valid 201 shape)");
    await screenshot(page1, "r6-01-authenticated-no-profile-greeting");
    assert(p1.length === 0, `A1 no page/console errors: ${JSON.stringify(p1)}`);
    assert(ctx1.events.filter((e) => e.t === "blocked-foreign").length === 0, "A1 no third-party connection attempted");
    assert(ctx1.events.filter((e) => e.t === "unexpected-api").length === 0, "A1 no unexpected mocked endpoint");
    reportLines.push("A1 done: no pageerror/console error/hydration error, no foreign request, mocks valid");

    await page1.close();
    if (ONLY === "A1") return failures;

    // ---- Acceptance 2: widths empty/populated ----------------------------
    reportLines.push("A2 start: authenticated empty + populated widths 320/375/414/768, no horizontal overflow");
    const seeded = [
      rep(11, SELF_ID, "Hemoglobin", "2026-08-01", [{ testName: "Hemoglobin", value: "13.8", unit: "g/dL", referenceRange: "13.5-17.5" }], { labName: "City Labs", notes: null }),
      rep(10, SELF_ID, "Fasting Blood Sugar", "2026-08-02", [{ testName: "Fasting Blood Sugar", value: "92", unit: "mg/dL", referenceRange: "70-100" }]),
    ];
    const ctxE = scenario({ authed: true, self: SELF, reports: [] });
    const ctxP = scenario({ authed: true, self: SELF, reports: seeded });
    for (const w of [320, 375, 414, 768]) {
      for (const [kind, ctx, markerText] of [
        ["empty", ctxE, "No reports exist yet. Click"],
        ["populated", ctxP, "Reports"],
      ]) {
        const pg = await browser.newPage({ viewport: { width: w, height: 900 } });
        const pp = watch(pg, ctx);
        installRoutes(pg, ctx);
        await pg.goto(`${ORIGIN}/records`, { waitUntil: "load" });
        await pg.getByText(markerText, { exact: false }).first().waitFor({ state: "visible", timeout: WAIT });
        await expectOverflowNone(pg, `${kind}@${w}`);
        if (w === 375 || w === 768) {
          await screenshot(pg, `r6-02-${kind}-${w}`);
        }
        if (kind === "populated" && w === 375) {
          assert((await pg.locator("tbody tr.reports-table__row").count()) === 2, `populated has 2 rows @${w}`);
        }
        assert(pp.length === 0, `A2 ${kind}@${w} no page/console errors: ${JSON.stringify(pp)}`);
        assert(ctx.events.filter((e) => e.t === "blocked-foreign").length === 0, `A2 ${kind}@${w} no foreign request`);
        await pg.close();
      }
    }
    reportLines.push("A2 done: 8 authenticated page loads, no document horizontal overflow, screenshots at 375/768");
    if (ONLY === "A2") return failures;

    // ---- Acceptance 3: add report, search, expand, delete, export ---------
    reportLines.push("A3 start: add-report defaults/backfill/overrides/payload, table expand, search, delete, export");
    const ctx3 = scenario({ authed: true, self: SELF, reports: [], extract: "report" });
    const page3 = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
    const p3 = watch(page3, ctx3);
    installRoutes(page3, ctx3);
    await page3.goto(`${ORIGIN}/records`, { waitUntil: "load" });
    await page3.getByText("No reports exist yet. Click").waitFor({ state: "visible", timeout: WAIT });
    await page3.getByRole("button", { name: "Add your first report" }).click();
    const reportDate = await page3.locator("#reportDate").inputValue();
    assert(reportDate === todayUtc(), `report date defaults to today (${reportDate})`);

    const combo = page3.locator('form.app-form input[role="combobox"]');
    await combo.fill("gluc");
    await page3.getByRole("option").filter({ hasText: "Fasting Blood Sugar" }).first().locator("button").click();
    assert((await page3.locator("#testUnit").inputValue()) === "mg/dL", "unit backfilled mg/dL");
    assert((await page3.locator("#testRange").inputValue()) === "70–100", "reference range backfilled 70–100");
    await page3.locator("#testValue").fill("118");
    await page3.locator("#testRange").fill("70–110 (fasting)");
    await page3.getByRole("button", { name: "Add result to list" }).click();

    await combo.fill("hba1c");
    await page3.getByRole("option").filter({ hasText: "HbA1c" }).first().locator("button").click();
    assert((await page3.locator("#testUnit").inputValue()) === "%", "HbA1c unit backfilled %");
    assert((await page3.locator("#testRange").inputValue()) === "4.0–5.6", "HbA1c range backfilled");
    await page3.locator("#testValue").fill("5.4");
    await page3.getByRole("button", { name: "Add result to list" }).click();
    await page3.getByText("Will be saved as:", { exact: false }).waitFor({ state: "visible" });
    const preview = await page3.locator(".form-title-preview").textContent();
    assert(preview.includes("Fasting Blood Sugar + 1 more"), `derived canonical title preview (${preview})`);
    await page3.locator("#labName").fill("City Diagnostics Lab");
    await page3.locator("#notes").fill("R6 synthetic");
    await page3.getByRole("button", { name: "Save report" }).click();
    await page3.getByText("Report saved.", { exact: true }).waitFor({ state: "visible", timeout: WAIT });
    await page3.getByRole("heading", { name: "Reports" }).waitFor({ state: "visible" });

    assert(ctx3.counters.create === 1, "one createReport sent");
    const post = ctx3.captures.reportPosts[0];
    assert(post.title === "Fasting Blood Sugar + 1 more", `title in payload canonical (${post.title})`);
    assert(post.reportDate === todayUtc(), "payload date = today");
    assert(post.labName === "City Diagnostics Lab" && post.notes === "R6 synthetic", "payload lab/notes");
    assert(post.results[0].testName === "Fasting Blood Sugar", "result 0 canonical testName");
    assert(post.results[0].value === "118" && post.results[0].unit === "mg/dL", "result 0 value/unit");
    assert(post.results[0].referenceRange === "70–110 (fasting)", "result 0 override preserved");
    assert(post.results[1].testName === "HbA1c" && post.results[1].value === "5.4" && post.results[1].unit === "%" && post.results[1].referenceRange === "4.0–5.6", "result 1 defaults");
    reportLines.push("A3 add-report payload verified: canonical derived title, today default, backfill + overrides");

    await page3.getByRole("button", { name: "Add a report" }).click();
    const combo2 = page3.locator('form.app-form input[role="combobox"]');
    await combo2.fill("creatinine");
    await page3.getByRole("option").filter({ hasText: "Creatinine" }).first().locator("button").click();
    await page3.locator("#testValue").fill("1.0");
    await page3.getByRole("button", { name: "Add result to list" }).click();
    await page3.getByRole("button", { name: "Save report" }).click();
    await page3.getByText("Report saved.", { exact: true }).waitFor({ state: "visible", timeout: WAIT });
    assert(ctx3.counters.create === 2, "two reports created");

    const rowCount = () => page3.locator("tbody tr.reports-table__row").count();
    assert((await rowCount()) === 2, "table shows 2 rows");
    await page3.locator("#reports-search").fill("diabetes");
    await page3.getByText("Fasting Blood Sugar + 1 more", { exact: true }).waitFor({ state: "visible" });
    assert((await rowCount()) === 1, "condition synonym 'diabetes' matches the FBS/HbA1c report (word not in text)");
    await page3.locator("#reports-search").fill("zzz-no-match");
    await page3.getByText("No reports match your search.").waitFor({ state: "visible" });
    await page3.locator("#reports-search").fill("fasting");
    await page3.getByText("Fasting Blood Sugar + 1 more", { exact: true }).waitFor({ state: "visible" });
    assert((await rowCount()) === 1, "search match narrows to 1 row");
    await page3.locator("#reports-search").fill("");

    await page3.getByRole("button", { name: "Expand details for Fasting Blood Sugar + 1 more" }).click();
    await page3.getByText("118 mg/dL (ref 70–110 (fasting))", { exact: false }).waitFor({ state: "visible" });
    await page3.getByText("R6 synthetic", { exact: true }).first().waitFor({ state: "visible" });
    await screenshot(page3, "r6-03-expanded-row-and-search");

    await page3.getByRole("button", { name: /^Delete report Creatinine / }).click();
    await page3.waitForFunction(() => document.body.innerText.includes("Fasting Blood Sugar + 1 more") && !document.body.innerText.includes("Creatinine"), null, { timeout: WAIT });
    assert((await rowCount()) === 1, "delete updates list to 1 report");
    assert(ctx3.captures.deleteIds.length === 1, "DELETE hit with reportId");

    const downloadPromise = page3.waitForEvent("download", { timeout: WAIT });
    await page3.getByRole("button", { name: "Export your data" }).click();
    const dl = await downloadPromise;
    const dlPath = join(SHOTS, "r6-export.json");
    await dl.saveAs(dlPath);
    const exported = JSON.parse(readFileSync(dlPath, "utf8"));
    assert(exported.schemaVersion === 1 && exported.exportedAt, "export schemaVersion 1 + exportedAt");
    assert(exported.people.length === 1 && exported.people[0].displayName === "Test Person", "export people synthetic");
    assert(exported.reports.length === 1 && exported.reports[0].title === "Fasting Blood Sugar + 1 more", "export reports synthetic + deleted report absent");
    reportLines.push("A3 done: expand/search/no-results/delete/export verified; export -> r6-export.json");
    if (ONLY === "A3") return failures;
    assert(p3.length === 0, `A3 no page/console errors: ${JSON.stringify(p3)}`);
    await page3.close();

    // ---- Acceptance 4: language persistence ------------------------------
    reportLines.push("A4 start: br-lang persistence en/te/kn + storage hygiene");
    const ctx4 = scenario({ authed: true, self: SELF, reports: seeded });
    const page4 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const p4 = watch(page4, ctx4);
    installRoutes(page4, ctx4);
    await page4.goto(`${ORIGIN}/records`, { waitUntil: "load" });
    await page4.getByText("Hi, Test Person!").waitFor({ state: "visible", timeout: WAIT });
    await page4.getByRole("button", { name: "తెలుగు" }).click();
    await page4.getByText("Namaskaram, Test Person!").waitFor({ state: "visible" });
    const te = await page4.evaluate(() => localStorage.getItem("br-lang"));
    assert(te === "te", `br-lang == te (${te})`);
    await page4.reload({ waitUntil: "load" });
    await page4.getByText("Namaskaram, Test Person!").waitFor({ state: "visible", timeout: WAIT });
    await page4.getByRole("button", { name: "ಕನ್ನಡ" }).click();
    await page4.getByText("Namaskara, Test Person!").waitFor({ state: "visible" });
    assert((await page4.evaluate(() => localStorage.getItem("br-lang"))) === "kn", "br-lang == kn after switch");
    await page4.getByRole("button", { name: "EN" }).click();
    await page4.getByText("Hi, Test Person!").waitFor({ state: "visible" });
    assert((await page4.evaluate(() => localStorage.getItem("br-lang"))) === "en", "br-lang == en after switch");

    const storage = await page4.evaluate(async () => {
      const keys = Object.keys(localStorage);
      const vals = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]));
      const dbs = await (indexedDB.databases ? indexedDB.databases().catch(() => []) : Promise.resolve([]));
      const regs = await navigator.serviceWorker?.getRegistrations().catch(() => []) ?? [];
      return { keys, vals, sess: sessionStorage.length, dbs: dbs.map((d) => d.name), sw: regs.length };
    });
    assert(storage.keys.length === 1 && storage.keys[0] === "br-lang", `localStorage only br-lang (${JSON.stringify(storage.keys)})`);
    assert(["en", "te", "kn"].includes(storage.vals["br-lang"]), "br-lang value in enum");
    assert(storage.sess === 0, "sessionStorage empty");
    assert(storage.dbs.length === 0, "IndexedDB empty");
    assert(storage.sw === 0, "no service worker");
    assert(JSON.stringify(storage.vals).includes("Test Person") === false, "no name/PHI in storage");
    reportLines.push("A4 done: te/kn persist through reload with correct greeting, no hydration errors; storage only br-lang");
    if (ONLY === "A4") return failures;
    assert(p4.length === 0, `A4 no page/console errors (incl hydration): ${JSON.stringify(p4)}`);
    await page4.close();

    // ---- Acceptance 5: OCR draft flow + rejected photo -------------------
    reportLines.push("A5 start: OCR extract -> unconfirmed draft, block-save, confirm, canonical payload, rejected UI");
    const ctx5 = scenario({ authed: true, self: SELF, reports: [], extract: "report" });
    const page5 = await browser.newPage({ viewport: { width: 1280, height: 1200 } });
    const p5 = watch(page5, ctx5);
    installRoutes(page5, ctx5);
    await page5.goto(`${ORIGIN}/records`, { waitUntil: "load" });
    await page5.getByText("No reports exist yet. Click").waitFor({ state: "visible", timeout: WAIT });
    const png = mkPng(640, 480);
    assert(png.length > 0, "synthetic photo buffer generated");
    const fileInput = page5.locator('input[type="file"][accept="image/*"]:not([capture])');
    await fileInput.setInputFiles({ name: "lab-report.png", mimeType: "image/png", buffer: png });
    // Auto-start on selection: no manual Read tap.
    await page5.getByText("Ready to review", { exact: false }).first().waitFor({ state: "visible", timeout: WAIT });
    assert(ctx5.counters.ocr === 1, "one ocr/extract mocked");
    assert(ctx5.captures.ocrPosts[0]?.mimeType === "image/jpeg", "client downscales photo to image/jpeg base64");
    assert((ctx5.captures.ocrPosts[0]?.imageBase64?.length ?? 0) > 100, "image base64 present");

    await page5.locator("article.draft-card").waitFor({ state: "visible" });
    await page5.getByText("Review report", { exact: true }).waitFor({ state: "visible" });
    await page5.getByRole("button", { name: "Save report" }).click();
    await page5.getByText("Pick a test from the list for every result before saving.").waitFor({ state: "visible" });
    assert(ctx5.counters.create === 0, "no save before catalog choice");
    await screenshot(page5, "r6-05-ocr-draft-unconfirmed");

    const draftCombo = page5.locator('input[role="combobox"][placeholder="Pick a test…"]');
    await draftCombo.fill("hemoglob");
    await page5.getByRole("option").filter({ hasText: "Hemoglobin" }).first().locator("button").click();
    assert((await page5.locator('input[aria-label^="Unit for"]').inputValue()) === "g/dL", "lab unit preserved");
    assert((await page5.locator('input[aria-label^="Reference range for"]').inputValue()) === "12.0–15.5", "lab range preserved (not overwritten by catalog)");
    await screenshot(page5, "r6-05-ocr-draft-confirmed");
    await page5.getByRole("button", { name: "Save report" }).click();
    await page5.getByRole("heading", { name: "Reports" }).waitFor({ state: "visible", timeout: WAIT });
    await page5.getByText("Hemoglobin", { exact: true }).first().waitFor({ state: "visible" });
    assert(ctx5.counters.create === 1, "OCR save hits createReport once");
    const ocrPost = ctx5.captures.reportPosts[0];
    assert(ocrPost.title === "Hemoglobin", `OCR canonical derived title (${ocrPost.title})`);
    assert(ocrPost.reportDate === todayUtc(), "OCR draft reportDate defaulted to today");
    assert(ocrPost.labName === "City Diagnostics Lab", "OCR labName carried");
    assert(ocrPost.results[0].testName === "Hemoglobin", "OCR canonical testName (not raw OCR text)");
    assert(ocrPost.results[0].value === "13.2" && ocrPost.results[0].unit === "g/dL" && ocrPost.results[0].referenceRange === "12.0–15.5", "OCR value/unit/range preserved verbatim");
    reportLines.push("A5 save-after-choice: canonical save payload verified");

    await page5.reload({ waitUntil: "load" });
    await page5.getByRole("heading", { name: "Reports" }).waitFor({ state: "visible", timeout: WAIT });
    ctx5.extract = "rejected";
    await fileInput.setInputFiles({ name: "selfie.png", mimeType: "image/png", buffer: png });
    // Auto-start on selection: no manual Read tap.
    await page5.getByText("Reading not found", { exact: false }).first().waitFor({ state: "visible", timeout: WAIT });
    await page5.getByText("Couldn’t find a readable medical report", { exact: false }).waitFor({ state: "visible" });
    assert((await page5.locator("article.draft-card").count()) === 0, "rejected photo adds no draft");
    assert(ctx5.counters.create === 1, "rejected photo does not create report");
    assert(ctx5.counters.ocr === 2, "second ocr/extract (rejected) mocked");
    await screenshot(page5, "r6-05-ocr-rejected");
    reportLines.push("A5 done: rejected/non-report UI verified (friendly message, no draft/save)");
    if (ONLY === "A5") return failures;
    assert(p5.length === 0, `A5 no page/console errors: ${JSON.stringify(p5)}`);
    await page5.close();

    // ---- Acceptance 6: slow OCR + logout race ----------------------------
    reportLines.push("A6 start: slow OCR while logout; reset-before-response; no stale draft/queue; storage clean");
    const ctx6 = scenario({ authed: true, self: SELF, reports: seeded, extract: "report" });
    ctx6.parks.extract = { called: false, resolveFns: [] };
    ctx6.parks.logout = { called: false, resolveFns: [] };
    const page6 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const p6 = watch(page6, ctx6);
    installRoutes(page6, ctx6);
    await page6.goto(`${ORIGIN}/records`, { waitUntil: "load" });
    await page6.getByRole("heading", { name: "Reports" }).waitFor({ state: "visible", timeout: WAIT });

    const fileInput6 = page6.locator('input[type="file"][accept="image/*"]:not([capture])');
    await fileInput6.setInputFiles({ name: "lab-report.png", mimeType: "image/png", buffer: png });
    // Auto-start on selection: no manual Read tap. The note shows
    // "Reading photos…" while one is in flight; the thumbnail shows "Reading…".
    await page6.getByText(/Reading photos…|Reading…/).first().waitFor({ state: "visible", timeout: WAIT });
    assert(ctx6.parks.extract.called === true, "OCR request parked (slow upstream)");

    await page6.getByRole("button", { name: "Sign out" }).click();
    assert(ctx6.parks.logout.called === true, "logout request parked (slow upstream)");
    await page6.getByText("Loading your records…", { exact: false }).waitFor({ state: "visible", timeout: WAIT });
    const cleared = await page6.evaluate(() => ({
      hasOcr: !!document.querySelector(".ocr-card"),
      hasStrip: !!document.querySelector(".ocr-strip"),
      hasRows: !!document.querySelector("tbody tr.reports-table__row"),
      hasName: document.body.innerText.includes("Test Person"),
    }));
    assert(!cleared.hasOcr && !cleared.hasStrip && !cleared.hasRows && !cleared.hasName, `PHI/photos cleared before logout reply (${JSON.stringify(cleared)})`);
    const storage6 = await page6.evaluate(() => ({ ls: { ...localStorage }, sess: sessionStorage.length }));
    assert(JSON.stringify(storage6).includes("Test Person") === false && JSON.stringify(storage6).includes("Hemoglobin") === false, "no medical data in persistence during logout");
    reportLines.push("A6 records/photos cleared while logout response still pending (single in-flight OCR request, none completed)");

    ctx6.parks.logout.resolveFns.forEach((r) => r());
    await page6.waitForURL("**/login", { timeout: WAIT });
    await page6.locator(".auth-card__title").waitFor({ state: "visible" });
    reportLines.push("A6 logout fulfilled -> /login reached; server-side authed=false");
    assert(ctx6.authed === false, "mock session revoked after logout");

    ctx6.parks.extract.resolveFns.forEach((r) => r());
    await new Promise((r) => setTimeout(r, 800));
    assert(ctx6.counters.create === 0, "late OCR reply did not create any report");
    assert(ctx6.counters.ocr === 1, "no second OCR request after logout");

    ctx6.authed = true;
    await page6.goto(`${ORIGIN}/records`, { waitUntil: "load" });
    await page6.getByRole("heading", { name: "Reports" }).waitFor({ state: "visible", timeout: WAIT });
    assert((await page6.locator("article.draft-card").count()) === 0, "no draft recreated after late OCR reply");
    assert((await page6.locator("tbody tr.reports-table__row").count()) === 2, "only seeded reports remain");
    const ph = p6.filter((x) => x.t !== "requestfailed" || !x.msg.includes("/api/v1/ocr/extract"));
    assert(ph.length === 0, `A6 no unexpected page/console errors: ${JSON.stringify(ph)}`);
    reportLines.push("A6 done: cancelled/late OCR cannot recreate draft; no leftover queue; persistence clean");
    if (ONLY === "A6") return failures;
    await page6.close();

    assert(failures.length === 0, "phase failures present");
  } catch (e) {
    failures.push(String(e && e.stack ? e.stack : e));
    log(`[r6] ERROR: ${e && e.message}`);
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    if (server.exitCode == null) {
      log("[r6] stopping own server child");
      const kill = spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
      await new Promise((r) => kill.on("exit", r));
    }
  }
  return failures;
}

const out = await run().catch((e) => { log(`[r6] FATAL ${e?.stack ?? e}`); return [`fatal:${e?.message}`]; });
const pass = out.length === 0;
log(pass ? "[r6] PASS — all bounded browser acceptance checks green" : `[r6] FAIL — ${out.length} problem(s)`);
writeFileSync(LOG, logLines.join("\n") + "\n", "utf8");

const md = [
  "# R6 fresh-build browser acceptance — report",
  "",
  `Date: ${new Date().toISOString()}`,
  `Result: **${pass ? "PASS" : "FAIL"}**`,
  `Problems: ${out.length ? out.join("\n\n") : "none"}`,
  "",
  "## Commands",
  "",
  "- `node tests/self-hosted/browser-acceptance.mjs` (spawns own `next start` child on 127.0.0.1:14301, mocks ALL `/api/v1` in-browser, drives Edge via playwright-core)",
  "",
  "## Notes",
  "",
  "- Browser-only mocked API acceptance (explicitly NOT a real DB/OCR/browser-server E2E).",
  "- Build gate `.agent-runs/waves/R6-build.done` = 0 before run.",
  "- Only the owned server child was started/stopped; `:4101` / `:4102` untouched.",
  "- Synthetic data only; no secrets read; no external network (foreign requests fail closed + would fail the run).",
  "",
  "## Screenshots",
  "",
].concat(reportLines.map((r) => `- ${r}`), [
  "",
  "## Gaps",
  "",
  "- All `/api/v1` traffic is a deterministic in-browser mock: auth/session/OTP, people, reports, OCR, export responses are fixture shapes, not the live Fastify API or Postgres.",
  "- OCR `imageBase64` sent by the client is decoded/used only as a mock body; real multimodal extraction is out of scope for this browser run.",
  "- Network latency/timeout behaviour beyond the two parked (OCR, logout) responses is not simulated.",
  "",
]);
writeFileSync(REPORT, md.join("\n"), "utf8");
log(`[r6] log -> .agent-runs/waves/R6-browser.log; report -> .agent-runs/waves/R6-report.md`);
process.exit(pass ? 0 : 1);
