// =============================================================================
// Drizzle + PostgreSQL (postgres.js) client for local/operations-only use.
//
// Do NOT import or run this module in Vercel, a browser, or an Edge bundle.
// Vercel serves only the static/client-rendered shell. Runtime health CRUD is
// browser -> Supabase with the user's JWT and database RLS; service_role is
// never a substitute for that user context.
// =============================================================================

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

/**
 * Creates a local/operations-only Drizzle client. DATABASE_URL belongs only in
 * a non-Vercel maintenance environment; no connection string is stored here.
 */
export function createDb(connectionString: string | undefined = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Configure it only for local/operations tooling, never Vercel or a browser.",
    );
  }

  const client = postgres(connectionString, {
    // Supabase poolers commonly use pgBouncer; named prepared statements are
    // inappropriate for transaction pooling.
    prepare: false,
    onnotice: () => {},
  });

  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;
export type AppSchema = typeof schema;
