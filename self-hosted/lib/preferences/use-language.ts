"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getLanguage } from "./language";

function subscribe(onChange: () => void) {
  window.addEventListener("br-language-change", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("br-language-change", onChange);
    window.removeEventListener("storage", onChange);
  };
}
const serverLanguage = () => "en" as const;
const clientReady = () => true;
const serverReady = () => false;

/** The server and initial hydration render agree; translations render once ready. */
export function useLanguage() {
  const lang = useSyncExternalStore(subscribe, getLanguage, serverLanguage);
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return { lang, ready };
}
