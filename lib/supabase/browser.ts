// The single browser Supabase client (AU1).
//
// Medical reads/writes happen ONLY through this client from "use client"
// modules in the user's browser: publishable/anon key + user JWT, RLS is the
// authorization boundary. This module must never be imported by server code —
// tests/architecture/medical-plane.test.mjs enforces that.
//
// Persistence note: supabase-js stores the *session tokens* in localStorage
// (storageKey below). That is Auth session state, not medical data; no
// medical record is ever written to browser persistence.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const AUTH_STORAGE_KEY = "bharath.auth";

let browserClient: SupabaseClient | null = null;

export function supabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL is not configured. Copy .env.example to .env.local and set the development project values."
    );
  }
  return url;
}

export function supabaseAnonKey(): string {
  // Supabase dashboards label this the "publishable" key; both spellings are
  // accepted so the env file matches either era of the dashboard UI.
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) is not configured. Copy .env.example to .env.local and set the development project values."
    );
  }
  return key;
}

export function getSupabaseBrowser(): SupabaseClient {
  if (typeof window === "undefined") {
    throw new Error("getSupabaseBrowser() was called outside the browser");
  }
  if (!browserClient) {
    browserClient = createClient(supabaseUrl(), supabaseAnonKey(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: AUTH_STORAGE_KEY,
      },
    });
  }
  return browserClient;
}

/** Test hook only: replace the singleton (component tests use a mock). */
export function _setSupabaseBrowserForTests(client: SupabaseClient | null): void {
  browserClient = client;
}
