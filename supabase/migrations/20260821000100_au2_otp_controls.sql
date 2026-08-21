-- =============================================================================
-- AU2 — invite allowlist and OTP abuse controls (service-only surfaces)
-- Bharath Reports / Project Blue Arrow
--
-- Production OTP delivery goes through the Supabase Auth Send SMS Hook, which
-- runs as trusted non-Vercel code (Supabase Edge Function) with the service
-- role. That hook needs three database-backed controls:
--
--   1. an invite allowlist (only allowlisted +91 numbers may receive OTP),
--   2. a per-phone daily OTP request counter (B2 app-side cap),
--   3. an audit-only kill-switch/flag surface the operator can flip without
--      SQL access (e.g. pause OTP during an incident).
--
-- The state tables live in the `private` schema: never exposed through the
-- Data API, no client grants, FORCE RLS. The functions live in `public` only
-- because PostgREST (the Edge Function's only SQL path) resolves the public
-- schema; execute is granted exclusively to service_role, and every function
-- is SECURITY DEFINER with fixed search_path.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Tables (private schema)
-- ---------------------------------------------------------------------------

-- Allowlisted pilot phone numbers. Inserted by the operator (founder) through
-- the trusted service path, never by the browser.
create table private.otp_allowlist (
  phone_e164 text primary key check (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  source     text not null default 'manual' check (char_length(source) <= 60),
  created_at timestamptz not null default now()
);

-- Per-phone, per-calendar-day (IST) OTP request counters. The hook increments
-- this before sending; the cap is enforced here so a compromised or mis-
-- configured hook cannot bypass it accidentally.
create table private.otp_request_counters (
  phone_e164   text not null check (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  request_day  date not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (phone_e164, request_day)
);

-- Operator-controlled OTP flags. OTP is disabled unless an explicit `enabled`
-- row exists — fail closed by default (no row = disabled).
create table private.otp_flags (
  flag       text primary key check (flag in ('enabled', 'disabled', 'dev_fixed_otp')),
  value      boolean not null,
  updated_at timestamptz not null default now()
);

alter table private.otp_allowlist enable row level security;
alter table private.otp_request_counters enable row level security;
alter table private.otp_flags enable row level security;
alter table private.otp_allowlist force row level security;
alter table private.otp_request_counters force row level security;
alter table private.otp_flags force row level security;

-- No policies on private tables: only the definer functions touch them.

-- ---------------------------------------------------------------------------
-- Service-only RPCs (public schema; EXECUTE granted to service_role only)
-- ---------------------------------------------------------------------------

create or replace function public.app_otp_add_allowlisted(
  p_phone_e164 text,
  p_source text default 'manual'
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.otp_allowlist (phone_e164, source)
  values (p_phone_e164, coalesce(nullif(btrim(p_source), ''), 'manual'))
  on conflict (phone_e164) do nothing;
end
$$;

create or replace function public.app_otp_remove_allowlisted(p_phone_e164 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.otp_allowlist where phone_e164 = p_phone_e164;
end
$$;

-- The hook's single entry point. Returns an abort reason string when OTP must
-- not be delivered; null means "allowed to send".
create or replace function public.app_otp_check_and_count(
  p_phone_e164 text,
  p_daily_cap integer default 10
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
  v_enabled boolean;
  v_allowed boolean;
  v_count integer;
begin
  if p_daily_cap < 1 or p_daily_cap > 100 then
    raise exception 'invalid daily cap' using errcode = '22023';
  end if;

  select f.value into v_enabled
  from private.otp_flags as f
  where f.flag = 'enabled';

  if v_enabled is not true then
    return 'otp_disabled';
  end if;

  select true into v_allowed
  from private.otp_allowlist as a
  where a.phone_e164 = p_phone_e164;

  if v_allowed is not true then
    -- Fail closed and generic: the hook must not reveal allowlist membership.
    return 'otp_disabled';
  end if;

  insert into private.otp_request_counters (phone_e164, request_day, request_count)
  values (p_phone_e164, v_day, 1)
  on conflict (phone_e164, request_day)
    do update set request_count = private.otp_request_counters.request_count + 1
  returning request_count into v_count;

  if v_count > p_daily_cap then
    return 'daily_cap_exceeded';
  end if;

  return null;
end
$$;

create or replace function public.app_otp_set_flag(p_flag text, p_value boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_flag not in ('enabled', 'disabled', 'dev_fixed_otp') then
    raise exception 'unknown flag' using errcode = '22023';
  end if;
  insert into private.otp_flags (flag, value)
  values (p_flag, p_value)
  on conflict (flag) do update set value = excluded.value, updated_at = now();
end
$$;

-- Read a flag value (service-only). Used by the hook to gate the dev
-- fixed-OTP logging path behind an explicit operator toggle.
create or replace function public.app_otp_flag_value(p_flag text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_flag not in ('enabled', 'disabled', 'dev_fixed_otp') then
    raise exception 'unknown flag' using errcode = '22023';
  end if;
  return coalesce((
    select f.value from private.otp_flags as f where f.flag = p_flag
  ), false);
end
$$;

-- ---------------------------------------------------------------------------
-- Ownership + grants: service_role executes, nothing else.
-- ---------------------------------------------------------------------------

alter function public.app_otp_add_allowlisted(text, text) owner to app_backend;
alter function public.app_otp_remove_allowlisted(text) owner to app_backend;
alter function public.app_otp_check_and_count(text, integer) owner to app_backend;
alter function public.app_otp_set_flag(text, boolean) owner to app_backend;
alter function public.app_otp_flag_value(text) owner to app_backend;

revoke all on function public.app_otp_add_allowlisted(text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_otp_remove_allowlisted(text) from public, anon, authenticated, service_role;
revoke all on function public.app_otp_check_and_count(text, integer) from public, anon, authenticated, service_role;
revoke all on function public.app_otp_set_flag(text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.app_otp_flag_value(text) from public, anon, authenticated, service_role;

grant execute on function public.app_otp_add_allowlisted(text, text) to service_role;
grant execute on function public.app_otp_remove_allowlisted(text) to service_role;
grant execute on function public.app_otp_check_and_count(text, integer) to service_role;
grant execute on function public.app_otp_set_flag(text, boolean) to service_role;
grant execute on function public.app_otp_flag_value(text) to service_role;

-- No client execute grants on any of these: `authenticated`/`anon` receive
-- nothing (default privileges are already revoked by DB1 baseline 5/5).

alter default privileges in schema private
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema private
  revoke execute on functions from public, anon, authenticated, service_role;

commit;
