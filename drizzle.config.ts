// =============================================================================
// Drizzle configuration for the typed PostgreSQL mirror only.
//
// `supabase/migrations/` is the authoritative, reviewed migration stream.
// Never run `drizzle-kit push` or `drizzle-kit migrate` against Supabase: they
// cannot preserve Auth FKs, RLS, grants, triggers, function ownership, or the
// private/outreach schema boundary. `npm run db:generate` is a local drift aid;
// generated SQL is never an apply path without an explicit human review.
// =============================================================================

import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
