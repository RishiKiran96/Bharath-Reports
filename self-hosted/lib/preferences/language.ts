// Greeting-language preference — the ONLY browser persistence in the app.
// Key is exactly `br-lang`, values strictly `en|te|kn`. Never store names,
// records, images, tokens, session IDs or any other preference through this
// module. All access is SSR-safe and storage-exception-safe; invalid values
// are rejected at runtime and never written.

export type AppLang = "en" | "te" | "kn";

export function isAppLang(value: unknown): value is AppLang {
  return value === "en" || value === "te" || value === "kn";
}

/** In-memory fallback when browser storage is unavailable: the switch still
 *  applies for this page session instead of silently no-oping. */
let memoryLang: AppLang | null = null;

/** Read the chosen greeting language; defaults to "en" on SSR, missing or invalid values. */
export function getLanguage(): AppLang {
  if (memoryLang) return memoryLang;
  try {
    if (typeof window === "undefined") return "en";
    const stored = window.localStorage.getItem("br-lang");
    return isAppLang(stored) ? stored : "en";
  } catch {
    return "en";
  }
}

/** Persist the greeting language. Invalid values are ignored and never written. */
export function setLanguage(lang: unknown): void {
  if (!isAppLang(lang)) return;
  memoryLang = lang;
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("br-lang", lang);
  } catch {
    /* storage unavailable — memoryLang above keeps the in-memory choice */
  }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event("br-language-change"));
  }
}
