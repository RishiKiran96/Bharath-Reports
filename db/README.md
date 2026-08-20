# `db/` — Drizzle typed PostgreSQL mirror

`schema.ts` mirrors the tables in `supabase/migrations/`; those SQL migrations
are the source of truth. Drizzle must **not** apply this schema to Supabase:
it cannot express Auth foreign keys, RLS, grants, trigger guards, function
ownership, or the private/outreach boundary.

| File | Purpose |
| --- | --- |
| `schema.ts` | Typed Postgres table definitions for local/operations tooling |
| `index.ts` | `createDb()` for local/operations-only maintenance tooling; never Vercel |

## Environment names only

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | Local/operations-only Supabase pooler connection for `createDb()`; never Vercel |
| `DIRECT_URL` | Optional local Drizzle inspection tooling; never committed |

## Rules

1. Apply database changes only with reviewed `supabase/migrations` via the
   Supabase CLI. Do not use `drizzle-kit push` or `drizzle-kit migrate`.
2. Keep `schema.ts` synchronized with each SQL table change. Auth FKs are
   deliberately plain UUID columns here because `auth` is Supabase-owned.
3. `npm run db:generate` is a local schema-drift aid only. Review any generated
   output; do not treat it as deployable SQL.
4. Do not import `index.ts`, `privateSchema`, or `outreachSchema` into Vercel
   or browser code. Vercel serves only static/CSR UI; runtime health CRUD goes
   browser-to-Supabase through PostgREST or `supabase-js` with a user JWT, so
   RLS remains in force.
5. `service_role` is for narrowly scoped non-Vercel trusted jobs only. It never
   belongs in any Vercel environment, browser bundle, or user CRUD path.
