# Supabase foundation (DB1)

This is the security-critical PostgreSQL foundation for Bharath Reports. It is
built for Supabase Auth phone OTP and user-JWT Row Level Security (RLS).
Vercel serves only the static/client-rendered shell; runtime health data goes
browser-to-Supabase under RLS. Review all changes here as health-data changes.

## Source of truth and migration order

`supabase/migrations/` is the only apply path. Drizzle is a typed mirror, not a
migration runner.

| Order | File | Purpose |
| --- | --- | --- |
| 1 | `20260820000000_db1_tables.sql` | Role, schemas, tables, constraints, FKs, indexes |
| 2 | `20260820000100_db1_functions.sql` | Fixed-search-path helpers and constrained RPCs |
| 3 | `20260820000200_db1_triggers.sql` | Actor setters, audit fan-out, timestamp/immutability guards |
| 4 | `20260820000300_db1_policies.sql` | RLS enabled + **FORCE RLS** and deny-by-default policies |
| 5 | `20260820000400_db1_grants.sql` | Explicit column/function grants and default-ACL lockdown |

The timestamp names are Supabase CLI migration versions. Never edit a migration
once any shared environment has applied it; add a later timestamped migration.
The five baseline migrations deliberately withhold client access until all
ownership, RLS, and grants are in place.

## Schema inventory

| Schema | Tables | Exposure |
| --- | --- | --- |
| `public` | `profiles`, `families`, `family_memberships`, `persons`, `family_invitations`, `person_authorizations`, `reports`, `report_results`, `medications`, `conditions`, `allergies`, `consents`, `feedback`, `help_requests`, `deletion_requests`, `audit_events` | Data API, but every table is FORCE RLS and least-privilege granted |
| `private` | `deleted_accounts` | Never a Data API schema; FORCE RLS, no client grants |
| `outreach` | `contacts`, `marketing_consents`, `sms_messages` | Never a Data API schema; FORCE RLS, no browser grants |

`person` is a health-record subject; `auth.users` is a login identity. A child
can have a person row without an account. There are no custom OTP/session
tables. Phone is normalized by Supabase Auth; the only app-side phone is the
short-lived, canonical E.164 invite or separate outreach contact. No health
table contains a phone number.

## Policy model

- **Viewer:** owner/manager of the family, an active `person_authorizations`
  row, or the account linked to that specific person.
- **Editor:** owner/manager only. A regular member is view-only for an
  explicitly authorized person.
- `report_results` resolves access through `report -> person`, so an attacker
  who guesses a parent/report UUID cannot read or write a child row.
- `anon` has no `public` schema usage, table grant, policy, or RPC grant.
- Client table writes are restricted to safe columns. It cannot set IDs that
  convey authority, `persons.user_id`, `created_by`, `created_at`, user IDs on
  consent/support records, or membership roles.
- `family_memberships`, `family_invitations`, `person_authorizations`, and
  `deletion_requests` have no client mutation policy or table mutation grant.
  Their mutations use narrowly scoped `app_*` RPCs after server-side checks.
- The owner is created atomically with a new family. A partial unique index and
  owner-removal guard enforce the V1 single-owner/no-transfer model. Deleting
  that owner’s family currently cascades records and removes other members'
  access; the product flow/notice for that impact is unresolved and blocks
  real-data launch.

The helper functions derive the caller from PostgREST's signed JWT request
settings (`private.request_uid()`), rather than accepting a user ID parameter
or requiring grants on Supabase's protected `auth` schema. The canonical parser
requires the signed `authenticated` role and rejects anonymous JWTs; both RLS
and privileged RPCs use it. These helpers are
`SECURITY DEFINER`, owned by the no-login
`app_backend` role, use `SET search_path = ''`, and fully qualify application
objects. `app_backend` has `BYPASSRLS` only because it must safely evaluate
membership predicates under FORCE RLS; it has explicit table grants and no
login. The direct-client guard triggers are intentionally `SECURITY INVOKER`:
a definer trigger would see `current_user = app_backend` and defeat the guard.

## Trust boundary

```text
browser ── user JWT ──> PostgREST / RPC ──> RLS + limited table grants
                                      │
                                      └── app_* definer RPC (rechecks verified JWT claims)

trusted non-Vercel ops job ── service_role ──> service-only deletion/housekeeping RPCs
                                              └── outreach schema
```

Use a user's JWT for user-context CRUD. **Never use `service_role` as a shortcut
for user CRUD**, and never send it to Vercel, browser code, public environment
variables, caches, logs, or this repository. It bypasses RLS. Service-only RPCs
are not executable by `authenticated`.

`app_invite_member` returns an invite token only to the authorized creator;
that same opaque token is accepted by `app_revoke_invite`. SMS/WhatsApp delivery
belongs in trusted non-Vercel code because provider credentials must never be
in the browser. Acceptance requires the caller's signed phone-auth JWT claim to
match the stored `+91…` invite exactly; the SQL layer does not query Supabase's
protected Auth tables. Duplicate phone/person tokens are blocked, and pending
tokens are invalidated when their creator loses manager authority.

`person_authorizations` proves a verified invite flow, **not** versioned adult
consent evidence. Exact consent text/version, withdrawal, and an age-18
transition/guardian handoff are unresolved product/legal flows and block
real-data launch until designed, stored, and independently reviewed.

## Audit coverage and limits

`audit_events` is append-only and records only timestamp, actor UUID, action,
entity UUID/type, and optional family UUID. It has **no JSON/payload/text/phone/
IP field**, so database code cannot put medical values into an audit payload.
Triggers cover all public mutable tables except the audit ledger itself and all
outreach tables. Family/account deletion cascades are also audited where rows
are still resolvable; app-level deletion milestones are explicit events.

Database audit is not a complete compliance log:

- SELECT/read events are not recorded by row triggers.
- Failed Auth/OTP events belong to Supabase Auth/provider logs.
- Client-side exports, prints, screenshots, and support handling require an
  application-level event/logging design.
- Audit UUIDs are metadata, not a substitute for retention, incident response,
  or legal/compliance review.

## Account deletion

1. A user calls `app_request_account_deletion()`. User-context writes stop at
   once; cancellation is available while status is `requested` or after a
   transactionally rolled-back SQL attempt is marked `failed`.
2. A scheduled **trusted non-Vercel** job calls `app_prepare_account_deletions()`.
   It safely retries `failed` requests and purges owned families, linked persons
   in other families, memberships,
   profile, consent/support rows, and creator references; it writes the
   metadata-only `private.deleted_accounts` proof ledger.
3. The job reads `app_pending_auth_deletions()`, calls the supported Supabase
   Auth Admin `deleteUser()` API, verifies success (or idempotent absence), then
   calls `app_mark_account_auth_deleted()`. The final RPC trusts only that
   service-role boundary and never queries the protected `auth.users` table.

The SQL layer intentionally does **not** delete `auth.users` directly. The job
must use the supported Auth Admin API and treat a previously absent user as an
idempotent success. If it fails after step 2, the account remains write-locked
and the private ledger lets operations retry Auth deletion without re-retaining
health data.

**Backup caveat:** a live-row purge is not instantaneous physical erasure from
already-created Supabase backups/PITR snapshots. State the provider's actual
retention period and restoration limitations accurately in the privacy notice.

## Local development and tests

`config.toml` has no cloud project ref or credential. Its `project_id` is a
local CLI label; `supabase link` state is under ignored `supabase/.temp/`.

```bash
# Requires Docker Desktop and the Supabase CLI (or npx).
bash supabase/tests/run-tests.sh

# Equivalent local inspection commands:
supabase start
supabase db reset --local
supabase test db --local
```

The runner refuses a linked project ref, uses `--local` for reset/test, applies
only the synthetic `seed.sql`, and executes `tests/database/00_structure.test.sql`,
`01_isolation.test.sql`, and `tests/http-claims.test.mjs`. The SQL suite runs 114
assertions with three synthetic Auth users/two families and proves cross-tenant
reads plus INSERT/UPDATE/DELETE denial for people, reports, results, medications,
conditions, and allergies. The local HTTP probe then exercises actual PostgREST
with signed, anonymous, wrong-role, mismatched-phone, accepted, and replayed JWT/
invite paths. It reads only ephemeral local demo secrets from Docker, never logs
them, and removes its fixed synthetic fixtures in a `finally` block.

## Production linking, push, and rollback

1. Run local tests first and have an independent reviewer inspect SQL/RLS/grants.
2. Link only on the operator machine: `supabase link --project-ref <ref>`.
   Do not commit `supabase/.temp/`.
3. Review `supabase db push --dry-run`, then run `supabase db push` with human
   approval against the intended environment. Do not give CI unattended
   production push permission.
4. In Supabase production API settings, keep `db-schemas` to `public` (and the
   Supabase GraphQL support schema only); never add `private` or `outreach`.

Migrations are forward-only. Prefer a reviewed fix-forward migration. For a
catastrophic production schema error, use only a provider-supported restore/PITR
process that is actually contracted and configured, with explicit acknowledgement
that it rolls back later writes too. Do not hand-edit health rows as a rollback
technique.

## Hosted compatibility gate before synthetic deployment

A local pass does not prove hosted role privileges or PostgREST behavior. Before
pushing even synthetic data, apply all five migrations to a clean disposable
hosted development project and fail closed unless introspection confirms
`app_backend` is `NOLOGIN NOINHERIT BYPASSRLS`, no role retains membership in
it, every owner/grant/FORCE-RLS assertion passes, and HTTP tests prove forged,
anonymous, wrong-role, mismatched-phone, expired, revoked, and stale JWT/invite
paths are denied. Do not apply this unverified baseline to production first.

## Independent-review gates before real data

- Reconfirm the custom no-login `app_backend` role and review every new definer
  function/owner change after each migration.
- Run the pgTAP suite against the exact local CLI/Postgres version, then repeat
  multi-user isolation tests in a non-production project.
- Independently review OTP rate limits, invite delivery/token handling, DLT/SMS
  registration, consent wording, DPDP/privacy policy, support access, backup
  retention, and the non-Vercel Auth Admin deletion worker/retry alerting.
- Close the adult withdrawal, age-18/guardian handoff, versioned adult-consent
  evidence, and owner-family-deletion impact flows before real data; this
  baseline intentionally does not solve those product/legal decisions.
- Add application-level read/export audit events before claiming complete audit
  coverage.
