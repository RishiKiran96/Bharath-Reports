# `db/` — Drizzle typed PostgreSQL mirror

`schema.ts` mirrors the tables in `supabase/migrations/`; the reviewed Supabase SQL migrations are the source of truth. Drizzle must **not** apply this schema: it cannot represent Auth foreign keys, RLS, grants, trigger guards, function ownership, or the private/outreach boundary.

| File | Purpose |
| --- | --- |
| `schema.ts` | Compile-time table metadata and shared value types |
| `index.ts` | Re-exports the typed metadata; deliberately has no database client |

## Rules

1. Apply changes only with reviewed `supabase/migrations` through the Supabase CLI. Never use `drizzle-kit push` or `drizzle-kit migrate` against Supabase.
2. Keep `schema.ts` synchronized with each SQL table change. Auth FKs remain plain UUID columns here because Supabase owns `auth`.
3. `npm run db:generate` is a local drift aid only. Generated SQL is ignored and is never a deployment artifact.
4. Do not add a raw PostgreSQL client or connection string to this directory. Runtime health CRUD is browser-to-Supabase through `supabase-js`/PostgREST with a user JWT, so RLS remains in force.
5. Do not import `privateSchema` or `outreachSchema` into browser code. `service_role` is limited to narrowly scoped non-Vercel trusted jobs and never belongs in Vercel, a browser bundle, or user CRUD.
