// Deterministic i18n tests (T8 translation worker): key parity, placeholder
// parity and non-English translations for Telugu and Kannada dictionaries.
// Runs under Node's built-in test runner with native TS type stripping.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dictFor, englishKeys, t, tIn } from "../../lib/i18n/strings.ts";

const PLACEHOLDER = /\{([a-zA-Z][a-zA-Z0-9]*)\}/g;

function placeholders(value: string): string[] {
  return [...value.matchAll(PLACEHOLDER)].map((m) => m[1]).sort();
}

test("every English key has Telugu and Kannada entries, with no extras", () => {
  for (const lang of ["te", "kn"] as const) {
    const en = new Set(englishKeys());
    const dict = dictFor(lang);
    const missing = englishKeys().filter((k) => !(k in dict));
    const extras = Object.keys(dict).filter((k) => !en.has(k));
    assert.deepEqual(missing, [], `${lang} missing keys`);
    assert.deepEqual(extras, [], `${lang} extra keys`);
  }
});

test("Telugu and Kannada translate every key away from English fallback", () => {
  // Keys whose canonical value is intentionally untranslated:
  const SAME_OK = new Set(["form.autoBadge", "records.table.refPrefix"]);
  for (const lang of ["te", "kn"] as const) {
    for (const key of englishKeys()) {
      const value = tIn(lang, key);
      assert.equal(value !== undefined, true, `${lang} missing ${key}`);
      if (SAME_OK.has(key)) continue;
      assert.notEqual(
        value,
        t(key),
        `${lang} value for ${key} is identical to English`,
      );
      // representative check: must be non-Latin script (Telugu/Kannada Unicode)
      const isTelugu = /[\u0C00-\u0C7F]/u.test(value);
      const isKannada = /[\u0C80-\u0CFF]/u.test(value);
      assert.ok(
        lang === "te" ? isTelugu : isKannada,
        `${lang} ${key} not in the expected script`,
      );
    }
  }
});

test("placeholder sets match English exactly for every key", () => {
  for (const lang of ["te", "kn"] as const) {
    for (const key of englishKeys()) {
      assert.deepEqual(
        placeholders(tIn(lang, key)),
        placeholders(t(key)),
        `${lang} ${key} placeholder mismatch`,
      );
    }
  }
});

test("interpolation works in Telugu and Kannada", () => {
  assert.equal(
    tIn("te", "records.reports.sub.many", { count: 7 }),
    "7 రిపోర్ట్లు, కొత్తవి పైన.",
  );
  assert.ok(tIn("kn", "login.otp.subtitle", { phone: "+91 90000 00000" }).includes("+91 90000 00000"));
  assert.ok(tIn("te", "error.sanity", { test: "HbA1c" }).includes("HbA1c"));
  assert.ok(tIn("kn", "family.members.label", { count: 3 }).includes("3"));
});

test("t() keeps the existing interface and honors an explicit locale override", () => {
  // explicit locale does not read persisted state (SSR-safe)
  assert.equal(t("login.title", undefined, "te"), "సైన్ ఇన్ చేయండి");
  assert.equal(t("login.title", undefined, "kn"), "ಸೈನ್ ಇನ್ ಮಾಡಿ");
  assert.equal(t("login.title", undefined, "en"), "Sign in");
  // English corrected copy checks
  assert.equal(t("records.langToggle.label"), "Interface language");
  assert.ok(t("family.subtitle").includes("does not share any medical records yet"));
  assert.ok(t("ocr.reassure").startsWith("This app keeps only the text records"));
  assert.ok(!/never stored on our servers|processed in memory/.test(t("ocr.reassure")));
  // new OCR error keys exist in all three languages
  for (const key of [
    "error.ocr.pdfNoText",
    "error.ocr.pdfTooLong",
    "error.ocr.monthlyLimit",
    "error.ocr.busy",
  ]) {
    for (const lang of ["en", "te", "kn"] as const) {
      const v = t(key, undefined, lang);
      assert.ok(v.length > 10, `${lang} ${key} missing`);
    }
  }
});
