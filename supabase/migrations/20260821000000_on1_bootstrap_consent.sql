-- =============================================================================
-- ON1 — privileged onboarding bootstrap + consent recording
-- Bharath Reports / Project Blue Arrow
--
-- The DB1 baseline deliberately lets clients create person rows with
-- relationship = 'self' but never set persons.user_id (the verified invite
-- flow owns that column). Onboarding is different: the account's OWN person
-- must be atomically created, linked to the authenticated user, and paired
-- with the versioned consent rows the user just accepted. This migration adds
-- that privileged, atomic path plus the consent-support RPCs used by the
-- onboarding UI.
--
-- No client role can set persons.user_id through table DML (guard trigger +
-- column grants), so the linking stays exclusive to these reviewed RPCs.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Canonical consent versions shipped with the client. The UI records exactly
-- the text it displayed; this table makes the shipped versions discoverable
-- for operations/counsel review and lets the bootstrap RPC reject unknown
-- versions instead of silently recording a mistyped one.
-- ---------------------------------------------------------------------------

create table public.consent_versions (
  version     text primary key check (char_length(btrim(version)) between 1 and 40),
  consent_type text not null check (consent_type in (
                 'account', 'health_record_storage', 'guardian_declaration'
               )),
  language    text not null check (language in ('en', 'te', 'kn')),
  published_at timestamptz not null default now(),
  unique (consent_type, language, version)
);

alter table public.consent_versions enable row level security;
alter table public.consent_versions force row level security;

-- Any signed-in user may read the catalogue (it contains no personal data).
create policy consent_versions_select_all on public.consent_versions
  for select to authenticated
  using (true);

grant select on public.consent_versions to authenticated;

-- ---------------------------------------------------------------------------
-- Onboarding bootstrap: create family + owner membership + linked self person
-- + account/storage consents + profile completion, atomically.
--
-- Idempotence rule: a user who already owns a family is already onboarded;
-- re-running raises instead of creating a second family (V1 single family).
-- ---------------------------------------------------------------------------

create or replace function public.app_onboard_self(
  p_family_name text,
  p_display_name text,
  p_date_of_birth date default null,
  p_sex text default null,
  p_blood_group text default null,
  p_language text default 'en',
  p_account_consent_version text,
  p_account_consent_text text,
  p_storage_consent_version text,
  p_storage_consent_text text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_family_id uuid;
  v_person_id uuid;
  v_account_version boolean;
  v_storage_version boolean;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  if p_language is null or p_language not in ('en', 'te', 'kn') then
    raise exception 'language must be en, te or kn' using errcode = '22023';
  end if;
  if p_sex is not null and p_sex not in ('male', 'female', 'other') then
    raise exception 'sex must be male, female or other' using errcode = '22023';
  end if;
  if p_blood_group is not null
     and p_blood_group not in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') then
    raise exception 'invalid blood group' using errcode = '22023';
  end if;

  -- V1 owns exactly one family per user. Membership elsewhere (invited as a
  -- member of someone else's family) is allowed; a second owned family is not.
  if exists (
    select 1
    from public.family_memberships as m
    where m.user_id = v_user_id and m.role = 'owner'
  ) then
    raise exception 'an owned family already exists' using errcode = '23505';
  end if;

  select true into v_account_version
  from public.consent_versions as c
  where c.consent_type = 'account'
    and c.language = p_language
    and c.version = p_account_consent_version;
  select true into v_storage_version
  from public.consent_versions as c
  where c.consent_type = 'health_record_storage'
    and c.language = p_language
    and c.version = p_storage_consent_version;

  if v_account_version is not true or v_storage_version is not true then
    raise exception 'consent version is not published for this language'
      using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_account_consent_text, ''))) < 10
     or char_length(btrim(coalesce(p_storage_consent_text, ''))) < 10 then
    raise exception 'consent text is required' using errcode = '22023';
  end if;

  insert into public.families (name)
  values (btrim(p_family_name))
  returning id into v_family_id;

  insert into public.family_memberships (family_id, user_id, role, display_name)
  values (v_family_id, v_user_id, 'owner', btrim(p_display_name));

  insert into public.persons
    (family_id, display_name, relationship, date_of_birth, sex, blood_group, user_id)
  values
    (v_family_id, btrim(p_display_name), 'self', p_date_of_birth, p_sex, p_blood_group, v_user_id)
  returning id into v_person_id;

  -- The user is accepting the versioned Blue Arrow text shown by the client;
  -- the exact text is preserved verbatim as consent evidence.
  insert into public.consents
    (user_id, person_id, consent_type, consent_version, consent_text, status, recorded_by)
  values
    (v_user_id, null, 'account', p_account_consent_version, p_account_consent_text, 'granted', v_user_id),
    (v_user_id, null, 'health_record_storage', p_storage_consent_version, p_storage_consent_text, 'granted', v_user_id);

  update public.profiles
  set display_name = btrim(p_display_name),
      language = p_language,
      onboarded_at = now()
  where id = v_user_id;

  return v_person_id;
end
$$;

-- ---------------------------------------------------------------------------
-- Guardian declaration consent: managers record the versioned guardian text
-- they attested for a child person. Uses the same published-version check.
-- (Adult authorization consents remain the invite/RPC path; this covers the
-- child-guardian declaration required by DPDP for minors.)
-- ---------------------------------------------------------------------------

create or replace function public.app_record_guardian_declaration(
  p_person_id uuid,
  p_consent_version text,
  p_consent_text text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_language text;
  v_version_ok boolean;
  v_consent_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  if not public.app_is_person_manager(p_person_id) then
    raise exception 'you do not manage that person' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.persons as p
    where p.id = p_person_id and p.relationship <> 'child'
  ) then
    raise exception 'guardian declaration applies to child persons only'
      using errcode = '22023';
  end if;

  select p.language into v_language
  from public.profiles as p
  where p.id = v_user_id;

  select true into v_version_ok
  from public.consent_versions as c
  where c.consent_type = 'guardian_declaration'
    and c.language = coalesce(v_language, 'en')
    and c.version = p_consent_version;

  if v_version_ok is not true then
    raise exception 'consent version is not published for this language'
      using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_consent_text, ''))) < 10 then
    raise exception 'consent text is required' using errcode = '22023';
  end if;

  insert into public.consents
    (user_id, person_id, consent_type, consent_version, consent_text, status, recorded_by)
  values
    (v_user_id, p_person_id, 'guardian_declaration', p_consent_version, p_consent_text, 'granted', v_user_id)
  returning id into v_consent_id;

  return v_consent_id;
end
$$;

-- ---------------------------------------------------------------------------
-- Ownership, grants, default-ACL lockdown (mirrors DB1 baseline 5/5 style).
-- ---------------------------------------------------------------------------

alter function public.app_onboard_self(text, text, date, text, text, text, text, text, text, text) owner to app_backend;
alter function public.app_record_guardian_declaration(uuid, text, text) owner to app_backend;

revoke all on function public.app_onboard_self(text, text, date, text, text, text, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_record_guardian_declaration(uuid, text, text) from public, anon, authenticated, service_role;

grant execute on function public.app_onboard_self(text, text, date, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.app_record_guardian_declaration(uuid, text, text) to authenticated;

-- Catalogue insertions are operator-only (service_role, via the trusted job),
-- never browser roles.
grant select on public.consent_versions to service_role;
grant insert, update on public.consent_versions to service_role;

alter default privileges in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated, service_role;

commit;
