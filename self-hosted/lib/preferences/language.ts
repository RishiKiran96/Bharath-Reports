// Greeting-language preference — the ONLY browser persistence in the app.
// Key is exactly `br-lang`, values strictly `en|te|kn`. Never store names,
// records, images, tokens, session IDs or any other preference through this
// module. All access is SSR-safe and storage-exception-safe; invalid values
// are rejected at runtime and never written.

export type AppLang = "en" | "te" | "kn";

export function isAppLang(value: unknown): value is AppLang {
  return value === "en" || value === "te" || value === "kn";
}

/** Read the persisted greeting language; defaults to "en" on SSR, missing or invalid values. */
export function getLanguage(): AppLang {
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
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("br-lang", lang);
  } catch {
    /* storage unavailable — language stays in-memory only */
  }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event("br-language-change"));
  }
}
