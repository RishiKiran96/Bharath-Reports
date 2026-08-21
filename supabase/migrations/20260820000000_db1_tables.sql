-- =============================================================================
-- DB1 baseline 1/5 — roles, private schemas, tables, constraints and indexes
-- Bharath Reports / Project Blue Arrow
--
-- This baseline is intentionally small. `auth.users` is the login identity;
-- `public.persons` is the subject of a health record. No custom OTP, session,
-- or medical-phone table is created here.
-- =============================================================================

begin;

-- This role owns only hardened database code. It cannot authenticate, has no
-- membership granted to client roles, and needs BYPASSRLS because helper
-- predicates must safely inspect membership rows under FORCE RLS.
do $$
declare
  v_role text;
begin
  if not exists (select 1 from pg_roles where rolname = 'app_backend') then
    create role app_backend nologin noinherit bypassrls;
  else
    -- Fail-safe reapplication: never trust attributes or memberships of a
    -- pre-existing role with this security-sensitive name.
    execute 'alter role app_backend nologin noinherit bypassrls';

    for v_role in
      select parent.rolname
      from pg_auth_members as am
      join pg_roles as parent on parent.oid = am.roleid
      join pg_roles as member on member.oid = am.member
      where member.rolname = 'app_backend'
    loop
      execute format('revoke %I from app_backend', v_role);
    end loop;

    for v_role in
      select member.rolname
      from pg_auth_members as am
      join pg_roles as parent on parent.oid = am.roleid
      join pg_roles as member on member.oid = am.member
      where parent.rolname = 'app_backend'
    loop
      execute format('revoke app_backend from %I', v_role);
    end loop;
  end if;
end
$$;

-- PostgreSQL requires the current migration role to be a member of a no-login
-- role before transferring function ownership to it. This temporary bootstrap
-- membership is revoked in baseline 5/5 after every ownership transfer.
grant app_backend to postgres;

create schema if not exists audit;
create schema if not exists private;
create schema if not exists outreach;

comment on schema audit is 'Internal append-only audit write path.';
comment on schema private is 'Non-Data-API tables and trigger functions.';
comment on schema outreach is 'Marketing data; never add this schema to PostgREST db-schemas.';

-- Required before ownership is transferred in later baseline migrations.
grant usage, create on schema public, audit, private to app_backend;

-- ---------------------------------------------------------------------------
-- Identity and family model
-- ---------------------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  language     text not null default 'en' check (language in ('en', 'te', 'kn')),
  -- Null until a future explicit onboarding-completion flow records it.
  onboarded_at timestamptz,
  updated_at   timestamptz not null default now()
);

create table public.families (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index families_created_by_idx on public.families (created_by);

create table public.family_memberships (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'manager', 'member')),
  display_name text not null default '' check (char_length(display_name) <= 120),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (family_id, user_id)
);
-- Owner transfer is deliberately out of scope for V1. The trigger layer also
-- prevents deleting or demoting the sole owner through an accidental admin DML.
create unique index family_memberships_one_owner_idx
  on public.family_memberships (family_id) where role = 'owner';
create index family_memberships_user_idx on public.family_memberships (user_id);

create table public.persons (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 120),
  relationship  text not null check (relationship in (
                   'self', 'spouse', 'parent', 'child', 'sibling', 'grandparent', 'other'
                 )),
  date_of_birth date,
  sex           text check (sex in ('male', 'female', 'other')),
  blood_group   text check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  -- A person may be linked to at most one authenticated adult. Client DML can
  -- never set this field; the phone-verified invite acceptance RPC does it.
  user_id       uuid unique references auth.users (id) on delete set null,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint persons_id_family_unique unique (id, family_id)
);
create unique index persons_one_self_per_family_idx
  on public.persons (family_id) where relationship = 'self';
create index persons_family_idx on public.persons (family_id);
create index persons_user_idx on public.persons (user_id);

-- An invitation is short-lived operational identity data, not a medical
-- record. It is deleted when accepted, revoked, or expired; no phone exists in
-- any health table. The phone must already be canonical Indian E.164.
create table public.family_invitations (
  id           uuid primary key default gen_random_uuid(),
  token        uuid not null unique default gen_random_uuid(),
  family_id    uuid not null references public.families (id) on delete cascade,
  phone_e164   text not null check (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  role         text not null default 'member' check (role in ('member', 'manager')),
  display_name text not null default '' check (char_length(display_name) <= 120),
  -- A non-null target means the invitee must claim this currently-unlinked
  -- adult person after Auth has verified the same phone.
  person_id    uuid,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default (now() + interval '7 days'),
  constraint family_invitations_person_family_fk
    foreign key (person_id, family_id)
    references public.persons (id, family_id) on delete cascade,
  check (expires_at > created_at)
);
create index family_invitations_expiry_idx on public.family_invitations (expires_at);
create unique index family_invitations_one_target_idx
  on public.family_invitations (person_id) where person_id is not null;
-- Rows are deleted on accept/revoke/expiry, so this blocks duplicate active
-- generic or person-specific invitations without retaining history.
create unique index family_invitations_one_phone_target_idx
  on public.family_invitations (
    family_id,
    phone_e164,
    coalesce(person_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

-- An explicit, revocable record that an adult successfully completed the
-- invitation flow for a particular person. Direct client mutation is denied.
-- It is not yet versioned legal-consent evidence; that launch-blocking flow
-- needs exact adult consent text/version before real data.
create table public.person_authorizations (
  id                 uuid primary key default gen_random_uuid(),
  person_id          uuid not null references public.persons (id) on delete cascade,
  authorized_user_id uuid not null references auth.users (id) on delete cascade,
  granted_via        text not null check (granted_via = 'invitation'),
  granted_at         timestamptz not null default now(),
  revoked_at         timestamptz,
  unique (person_id, authorized_user_id),
  check (revoked_at is null or revoked_at >= granted_at)
);
create index person_authorizations_active_user_idx
  on public.person_authorizations (authorized_user_id) where revoked_at is null;

-- ---------------------------------------------------------------------------
-- Person-scoped health records
-- ---------------------------------------------------------------------------

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references public.persons (id) on delete cascade,
  report_date date not null,
  lab_name    text check (lab_name is null or char_length(btrim(lab_name)) between 1 and 120),
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  notes       text check (notes is null or char_length(notes) <= 2000),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index reports_person_date_idx on public.reports (person_id, report_date desc);

create table public.report_results (
  id              uuid primary key default gen_random_uuid(),
  report_id       uuid not null references public.reports (id) on delete cascade,
  test_name       text not null check (char_length(btrim(test_name)) between 1 and 200),
  result_value    text not null check (char_length(btrim(result_value)) between 1 and 100),
  unit            text check (unit is null or char_length(unit) <= 50),
  reference_range text check (reference_range is null or char_length(reference_range) <= 100),
  flag            text check (flag in ('normal', 'high', 'low', 'abnormal')),
  sort_order      integer not null default 0 check (sort_order >= 0),
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index report_results_report_sort_idx on public.report_results (report_id, sort_order);

create table public.medications (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references public.persons (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 200),
  dosage     text check (dosage is null or char_length(dosage) <= 100),
  frequency  text check (frequency is null or char_length(frequency) <= 100),
  started_on date,
  ended_on   date,
  active     boolean not null default true,
  notes      text check (notes is null or char_length(notes) <= 2000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_on is null or started_on is null or ended_on >= started_on)
);
create index medications_person_active_idx on public.medications (person_id, active);

create table public.conditions (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null references public.persons (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 200),
  diagnosed_on date,
  status       text not null default 'active' check (status in ('active', 'resolved')),
  notes        text check (notes is null or char_length(notes) <= 2000),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index conditions_person_status_idx on public.conditions (person_id, status);

create table public.allergies (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references public.persons (id) on delete cascade,
  allergen   text not null check (char_length(btrim(allergen)) between 1 and 200),
  reaction   text check (reaction is null or char_length(reaction) <= 200),
  severity   text check (severity in ('mild', 'moderate', 'severe')),
  noted_on   date,
  notes      text check (notes is null or char_length(notes) <= 2000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index allergies_person_idx on public.allergies (person_id);

-- ---------------------------------------------------------------------------
-- Consent, support, and deletion lifecycle
-- ---------------------------------------------------------------------------

-- Consent rows are append-only. A withdrawal is a new row, never an UPDATE.
create table public.consents (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  person_id       uuid references public.persons (id) on delete cascade,
  consent_type    text not null check (consent_type in (
                    'account', 'health_record_storage', 'guardian_declaration'
                  )),
  consent_version text not null check (char_length(btrim(consent_version)) between 1 and 40),
  consent_text    text not null check (char_length(consent_text) between 1 and 5000),
  status          text not null check (status in ('granted', 'withdrawn')),
  recorded_by     uuid references auth.users (id) on delete set null,
  recorded_at     timestamptz not null default now(),
  check (person_id is null or consent_type = 'guardian_declaration')
);
create index consents_user_recorded_idx on public.consents (user_id, recorded_at desc);
create index consents_person_recorded_idx on public.consents (person_id, recorded_at desc);

create table public.feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  category   text not null check (category in ('bug', 'suggestion', 'praise', 'complaint', 'other')),
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_user_created_idx on public.feedback (user_id, created_at desc);

create table public.help_requests (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  topic           text not null check (char_length(btrim(topic)) between 1 and 120),
  details         text not null check (char_length(btrim(details)) between 1 and 2000),
  contact_channel text not null default 'in_app' check (contact_channel in ('phone', 'email', 'in_app')),
  created_at      timestamptz not null default now()
);
create index help_requests_user_created_idx on public.help_requests (user_id, created_at desc);

-- The free-text reason is intentionally omitted. A proof ledger survives a
-- completed request, while user-entered support content is not retained.
create table public.deletion_requests (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'requested' check (status in (
               'requested', 'processing', 'data_purged', 'cancelled', 'failed'
             )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index deletion_requests_one_active_user_idx
  on public.deletion_requests (user_id)
  where status in ('requested', 'processing', 'data_purged', 'failed');
create index deletion_requests_pending_idx
  on public.deletion_requests (created_at) where status = 'requested';

-- Private proof of a deletion workflow. It deliberately has no FK to
-- auth.users so it remains after Auth Admin deletes the identity. It contains
-- no medical data and no user-entered reason.
create table private.deleted_accounts (
  user_id             uuid primary key,
  requested_at        timestamptz not null,
  data_purged_at      timestamptz not null default now(),
  auth_deleted_at     timestamptz,
  owned_family_count  integer not null default 0 check (owned_family_count >= 0),
  check (auth_deleted_at is null or auth_deleted_at >= data_purged_at)
);
create index deleted_accounts_pending_auth_idx
  on private.deleted_accounts (data_purged_at) where auth_deleted_at is null;

-- Strictly metadata-only ledger: there is deliberately no json/meta/payload,
-- no phone, no name, no IP, and no medical value column to misuse.
create table public.audit_events (
  id            uuid primary key default gen_random_uuid(),
  occurred_at   timestamptz not null default now(),
  actor_user_id uuid,
  action        text not null check (action in (
                  'profiles.created', 'profiles.updated', 'profiles.deleted',
                  'families.created', 'families.updated', 'families.deleted',
                  'family_memberships.created', 'family_memberships.updated', 'family_memberships.deleted',
                  'family_invitations.created', 'family_invitations.updated', 'family_invitations.deleted',
                  'person_authorizations.created', 'person_authorizations.updated', 'person_authorizations.deleted',
                  'persons.created', 'persons.updated', 'persons.deleted',
                  'reports.created', 'reports.updated', 'reports.deleted',
                  'report_results.created', 'report_results.updated', 'report_results.deleted',
                  'medications.created', 'medications.updated', 'medications.deleted',
                  'conditions.created', 'conditions.updated', 'conditions.deleted',
                  'allergies.created', 'allergies.updated', 'allergies.deleted',
                  'consents.created', 'consents.updated', 'consents.deleted',
                  'feedback.created', 'feedback.updated', 'feedback.deleted',
                  'help_requests.created', 'help_requests.updated', 'help_requests.deleted',
                  'deletion_requests.created', 'deletion_requests.updated', 'deletion_requests.deleted',
                  'contacts.created', 'contacts.updated', 'contacts.deleted',
                  'marketing_consents.created', 'marketing_consents.updated', 'marketing_consents.deleted',
                  'sms_messages.created', 'sms_messages.updated', 'sms_messages.deleted',
                  'deletion.data_purged', 'deletion.auth_deleted', 'deletion.failed'
                )),
  entity_type   text not null check (char_length(entity_type) between 1 and 60),
  entity_id     uuid not null,
  family_id     uuid
);
create index audit_events_family_occurred_idx on public.audit_events (family_id, occurred_at desc);
create index audit_events_actor_occurred_idx on public.audit_events (actor_user_id, occurred_at desc);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- Separate outreach schema (never part of the public Data API)
-- ---------------------------------------------------------------------------

create table outreach.contacts (
  id          uuid primary key default gen_random_uuid(),
  phone_e164  text not null unique check (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  source      text check (source is null or char_length(source) <= 60),
  campaign    text check (campaign is null or char_length(campaign) <= 60),
  status      text not null default 'pending' check (status in ('pending', 'opted_in', 'opted_out')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table outreach.marketing_consents (
  id              uuid primary key default gen_random_uuid(),
  contact_id      uuid not null references outreach.contacts (id) on delete cascade,
  consent_version text not null check (char_length(btrim(consent_version)) between 1 and 40),
  consent_text    text not null check (char_length(consent_text) between 1 and 5000),
  channel         text not null check (channel in ('sms', 'whatsapp', 'email')),
  status          text not null check (status in ('granted', 'withdrawn')),
  recorded_at     timestamptz not null default now()
);
create index marketing_consents_contact_recorded_idx
  on outreach.marketing_consents (contact_id, recorded_at desc);

create table outreach.sms_messages (
  id          uuid primary key default gen_random_uuid(),
  contact_id  uuid not null references outreach.contacts (id) on delete cascade,
  template_id text check (template_id is null or char_length(template_id) <= 60),
  direction   text not null default 'outbound' check (direction in ('outbound', 'inbound')),
  status      text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'failed')),
  sent_at     timestamptz,
  error       text check (error is null or char_length(error) <= 500)
);
create index sms_messages_contact_idx on outreach.sms_messages (contact_id, sent_at desc);

commit;
