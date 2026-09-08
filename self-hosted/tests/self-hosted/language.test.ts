// Tests for the greeting-language preference helper (R3). The ONLY browser
// persistence allowed in the app: literal key `br-lang`, values en|te|kn.
// Runs under Node's built-in test runner with native TypeScript type
// stripping (Node >= 22.13); `window` is stubbed per test.
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { getLanguage, setLanguage, isAppLang } from "../../lib/preferences/language.ts";

type Store = Record<string, string>;

function installWindow(
  store: Store,
  opts?: { throwOnRead?: boolean; throwOnWrite?: boolean; writes?: string[] },
) {
  const g = globalThis as unknown as { window: unknown };
  g.window = {
    localStorage: {
      getItem: (k: string): string | null => {
        if (opts?.throwOnRead) throw new Error("storage denied");
        return store[k] ?? null;
      },
      setItem: (k: string, v: string): void => {
        opts?.writes?.push(`${k}=${v}`);
        if (opts?.throwOnWrite) throw new Error("storage denied");
        store[k] = v;
      },
    },
  };
}

function removeWindow() {
  delete (globalThis as unknown as { window?: unknown }).window;
}

beforeEach(() => {
  removeWindow();
});

afterEach(() => {
  removeWindow();
});

test("isAppLang accepts only en/te/kn", () => {
  assert.equal(isAppLang("en"), true);
  assert.equal(isAppLang("te"), true);
  assert.equal(isAppLang("kn"), true);
  for (const bad of [
    "",
    "EN",
    "en ",
    " en",
    "fr",
    "en<script>alert(1)</script>",
    "__proto__",
    "constructor",
    "te\u0000",
    null,
    undefined,
    0,
    {},
    [],
    true,
  ]) {
    assert.equal(isAppLang(bad), false, `must reject ${JSON.stringify(bad)}`);
  }
});

test("getLanguage defaults to en on SSR (no window)", () => {
  removeWindow();
  assert.equal(getLanguage(), "en");
});

test("getLanguage returns the stored value when valid", () => {
  installWindow({ "br-lang": "te" });
  assert.equal(getLanguage(), "te");
});

test("getLanguage falls back to en for invalid/malicious stored values", () => {
  for (const stored of [
    "fr",
    "EN",
    "en ",
    "",
    "en<script>alert(1)</script>",
    '{"__proto__":"kn"}',
    "__proto__",
    "kn,te",
  ]) {
    installWindow({ "br-lang": stored });
    assert.equal(getLanguage(), "en", `must ignore stored ${JSON.stringify(stored)}`);
  }
});

test("getLanguage falls back to en when storage throws", () => {
  installWindow({}, { throwOnRead: true });
  assert.equal(getLanguage(), "en");
});

test("setLanguage persists valid values under br-lang", () => {
  const store: Store = {};
  installWindow(store);
  setLanguage("kn");
  assert.equal(store["br-lang"], "kn");
  setLanguage("en");
  assert.equal(store["br-lang"], "en");
});

test("setLanguage never writes invalid/malicious values", () => {
  for (const bad of [
    "fr",
    "EN",
    "",
    "en<script>alert(1)</script>",
    "__proto__",
    null,
    undefined,
    0,
    {},
    ["te"],
  ]) {
    const store: Store = { "br-lang": "en" };
    const writes: string[] = [];
    installWindow(store, { writes });
    setLanguage(bad);
    assert.deepEqual(writes, [], `must never write ${JSON.stringify(bad)}`);
    assert.equal(store["br-lang"], "en");
  }
});

test("setLanguage is SSR-safe and swallows storage exceptions", () => {
  removeWindow();
  assert.doesNotThrow(() => setLanguage("te"));
  installWindow({ "br-lang": "en" }, { throwOnWrite: true });
  assert.doesNotThrow(() => setLanguage("te"));
});
