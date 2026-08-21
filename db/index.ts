// Typed table metadata only. Runtime health-data access is browser-to-Supabase
// through the publishable key, the user's JWT, and PostgreSQL RLS.
//
// Do not add a raw PostgreSQL client here and do not import this module into a
// Vercel server route. Supabase SQL migrations are the schema source of truth.
export * from "./schema";
