-- =============================================================================
-- DB1 baseline 3/5 — audit fan-out, actor setters, timestamps and row guards
--
-- Guard functions that inspect current_user are SECURITY INVOKER on purpose:
-- making them SECURITY DEFINER would turn current_user into app_backend and
-- silently let a direct authenticated UPDATE evade the guard.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Metadata-only audit fan-out
-- ---------------------------------------------------------------------------

create or replace function private.audit_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity_id uuid;
  v_family_id uuid;
  v_person_id uuid;
  v_report_id uuid;
  v_action text := tg_table_name || '.' ||
    case tg_op
      when 'INSERT' then 'created'
      when 'UPDATE' then 'updated'
      when 'DELETE' then 'deleted'
    end;
begin
  if tg_op = 'DELETE' then
    v_entity_id := old.id;
  else
    v_entity_id := new.id;
  end if;

  case tg_table_name
    when 'families' then
      if tg_op = 'DELETE' then v_family_id := old.id; else v_family_id := new.id; end if;
    when 'family_memberships', 'family_invitations' then
      if tg_op = 'DELETE' then v_family_id := old.family_id; else v_family_id := new.family_id; end if;
    when 'persons' then
      if tg_op = 'DELETE' then v_family_id := old.family_id; else v_family_id := new.family_id; end if;
    when 'reports', 'medications', 'conditions', 'allergies', 'consents', 'person_authorizations' then
      if tg_op = 'DELETE' then v_person_id := old.person_id; else v_person_id := new.person_id; end if;
      if v_person_id is not null then
        select p.family_id into v_family_id from public.persons as p where p.id = v_person_id;
      end if;
    when 'report_results' then
      if tg_op = 'DELETE' then v_report_id := old.report_id; else v_report_id := new.report_id; end if;
      select p.family_id into v_family_id
      from public.reports as r
      join public.persons as p on p.id = r.person_id
      where r.id = v_report_id;
    else
      -- profiles, feedback, help_requests, deletion_requests, and outreach
      -- records deliberately have no health-family scope in the audit ledger.
      null;
  end case;

  perform audit.record(v_action, tg_table_name, v_entity_id, v_family_id);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- Timestamp and actor setters
-- ---------------------------------------------------------------------------

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- All tables using this trigger have created_by + created_at. A caller cannot
-- choose a different actor or backdate a new row; the source is Auth JWT state.
create or replace function private.set_created_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.request_uid() is not null then
    new.created_by := private.request_uid();
    new.created_at := now();
  end if;
  return new;
end
$$;

create or replace function private.set_consent_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.request_uid() is not null then
    new.user_id := private.request_uid();
    new.recorded_by := private.request_uid();
    new.recorded_at := now();
  end if;
  return new;
end
$$;

-- feedback and help_requests use the same user_id/created_at shape.
create or replace function private.set_user_owned_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.request_uid() is not null then
    new.user_id := private.request_uid();
    new.created_at := now();
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- Direct-client row guards (all SECURITY INVOKER)
-- ---------------------------------------------------------------------------

create or replace function private.guard_created_columns()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.created_by is distinct from old.created_by
          or new.created_at is distinct from old.created_at) then
    raise exception 'created_by and created_at are immutable for client roles'
      using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function private.guard_person_user_id()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and new.user_id is distinct from old.user_id then
    raise exception 'person.user_id may only be changed by the verified invite flow'
      using errcode = '42501';
  end if;
  return new;
end
$$;

-- app_delete_family and app_prepare_account_deletions set this transaction-
-- local flag after checking their authorization. A browser cannot issue raw SQL
-- to set it, and direct client DML has neither table grants nor a policy.
create or replace function private.guard_owner_membership()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trusted_removal boolean := current_user not in ('anon', 'authenticated')
    and coalesce(current_setting('app.allow_owner_removal', true), '') = 'on';
begin
  if tg_op = 'DELETE' and old.role = 'owner' and not v_trusted_removal then
    raise exception 'owner membership may not be removed directly' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if old.role = 'owner' and new.role <> 'owner' and not v_trusted_removal then
      raise exception 'owner membership may not be demoted directly' using errcode = '42501';
    end if;
    if new.role = 'owner' and old.role <> 'owner' then
      raise exception 'owner transfer is not supported' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create or replace function private.guard_invitation_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'invitations may only be changed by trusted code' using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function private.guard_authorization_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'person authorizations may only be changed by trusted code' using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function private.guard_deletion_request_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'deletion requests may only be changed by trusted code' using errcode = '42501';
  end if;
  if old.status = 'data_purged' and new.status <> 'data_purged' then
    raise exception 'data-purged deletion requests are final' using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function private.guard_audit_append_only()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'audit_events is append-only' using errcode = '42501';
end
$$;

-- A trusted deletion scrub may null recorded_by before the Auth identity is
-- removed. Direct client UPDATE remains categorically blocked.
create or replace function private.guard_consents_no_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'consents are append-only; record a withdrawal as a new row'
      using errcode = '42501';
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- Trigger wiring
-- ---------------------------------------------------------------------------

-- Audit every application/outreach mutation. Audit events themselves have no
-- trigger so the append-only ledger cannot recursively audit its own insert.
create trigger trg_profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function private.audit_change();
create trigger trg_families_audit
  after insert or update or delete on public.families
  for each row execute function private.audit_change();
create trigger trg_family_memberships_audit
  after insert or update or delete on public.family_memberships
  for each row execute function private.audit_change();
create trigger trg_family_invitations_audit
  after insert or update or delete on public.family_invitations
  for each row execute function private.audit_change();
create trigger trg_person_authorizations_audit
  after insert or update or delete on public.person_authorizations
  for each row execute function private.audit_change();
create trigger trg_persons_audit
  after insert or update or delete on public.persons
  for each row execute function private.audit_change();
create trigger trg_reports_audit
  after insert or update or delete on public.reports
  for each row execute function private.audit_change();
create trigger trg_report_results_audit
  after insert or update or delete on public.report_results
  for each row execute function private.audit_change();
create trigger trg_medications_audit
  after insert or update or delete on public.medications
  for each row execute function private.audit_change();
create trigger trg_conditions_audit
  after insert or update or delete on public.conditions
  for each row execute function private.audit_change();
create trigger trg_allergies_audit
  after insert or update or delete on public.allergies
  for each row execute function private.audit_change();
create trigger trg_consents_audit
  after insert or update or delete on public.consents
  for each row execute function private.audit_change();
create trigger trg_feedback_audit
  after insert or update or delete on public.feedback
  for each row execute function private.audit_change();
create trigger trg_help_requests_audit
  after insert or update or delete on public.help_requests
  for each row execute function private.audit_change();
create trigger trg_deletion_requests_audit
  after insert or update or delete on public.deletion_requests
  for each row execute function private.audit_change();
create trigger trg_outreach_contacts_audit
  after insert or update or delete on outreach.contacts
  for each row execute function private.audit_change();
create trigger trg_outreach_marketing_consents_audit
  after insert or update or delete on outreach.marketing_consents
  for each row execute function private.audit_change();
create trigger trg_outreach_sms_messages_audit
  after insert or update or delete on outreach.sms_messages
  for each row execute function private.audit_change();

create trigger trg_profiles_touch
  before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger trg_families_touch
  before update on public.families
  for each row execute function private.touch_updated_at();
create trigger trg_family_memberships_touch
  before update on public.family_memberships
  for each row execute function private.touch_updated_at();
create trigger trg_persons_touch
  before update on public.persons
  for each row execute function private.touch_updated_at();
create trigger trg_reports_touch
  before update on public.reports
  for each row execute function private.touch_updated_at();
create trigger trg_report_results_touch
  before update on public.report_results
  for each row execute function private.touch_updated_at();
create trigger trg_medications_touch
  before update on public.medications
  for each row execute function private.touch_updated_at();
create trigger trg_conditions_touch
  before update on public.conditions
  for each row execute function private.touch_updated_at();
create trigger trg_allergies_touch
  before update on public.allergies
  for each row execute function private.touch_updated_at();
create trigger trg_deletion_requests_touch
  before update on public.deletion_requests
  for each row execute function private.touch_updated_at();
create trigger trg_outreach_contacts_touch
  before update on outreach.contacts
  for each row execute function private.touch_updated_at();

create trigger trg_families_set_created_actor
  before insert on public.families
  for each row execute function private.set_created_actor();
create trigger trg_persons_set_created_actor
  before insert on public.persons
  for each row execute function private.set_created_actor();
create trigger trg_reports_set_created_actor
  before insert on public.reports
  for each row execute function private.set_created_actor();
create trigger trg_report_results_set_created_actor
  before insert on public.report_results
  for each row execute function private.set_created_actor();
create trigger trg_medications_set_created_actor
  before insert on public.medications
  for each row execute function private.set_created_actor();
create trigger trg_conditions_set_created_actor
  before insert on public.conditions
  for each row execute function private.set_created_actor();
create trigger trg_allergies_set_created_actor
  before insert on public.allergies
  for each row execute function private.set_created_actor();
create trigger trg_consents_set_actor
  before insert on public.consents
  for each row execute function private.set_consent_actor();
create trigger trg_feedback_set_actor
  before insert on public.feedback
  for each row execute function private.set_user_owned_actor();
create trigger trg_help_requests_set_actor
  before insert on public.help_requests
  for each row execute function private.set_user_owned_actor();

create trigger trg_families_guard_created
  before update on public.families
  for each row execute function private.guard_created_columns();
create trigger trg_persons_guard_created
  before update on public.persons
  for each row execute function private.guard_created_columns();
create trigger trg_reports_guard_created
  before update on public.reports
  for each row execute function private.guard_created_columns();
create trigger trg_report_results_guard_created
  before update on public.report_results
  for each row execute function private.guard_created_columns();
create trigger trg_medications_guard_created
  before update on public.medications
  for each row execute function private.guard_created_columns();
create trigger trg_conditions_guard_created
  before update on public.conditions
  for each row execute function private.guard_created_columns();
create trigger trg_allergies_guard_created
  before update on public.allergies
  for each row execute function private.guard_created_columns();

create trigger trg_persons_guard_user_id
  before update on public.persons
  for each row execute function private.guard_person_user_id();
create trigger trg_family_memberships_guard_owner
  before update or delete on public.family_memberships
  for each row execute function private.guard_owner_membership();
create trigger trg_family_invitations_guard_update
  before update on public.family_invitations
  for each row execute function private.guard_invitation_update();
create trigger trg_person_authorizations_guard_update
  before update on public.person_authorizations
  for each row execute function private.guard_authorization_update();
create trigger trg_deletion_requests_guard_update
  before update on public.deletion_requests
  for each row execute function private.guard_deletion_request_update();
create trigger trg_consents_guard_update
  before update on public.consents
  for each row execute function private.guard_consents_no_update();
create trigger trg_audit_events_append_only
  before update or delete on public.audit_events
  for each row execute function private.guard_audit_append_only();

-- The Auth hook is a database invariant, not a browser-visible RPC.
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.app_handle_new_user();

-- Auth signup may occur before baseline 5/5 grants final client ACLs.
-- This is trigger-only execution, not a browser-visible RPC grant.
grant execute on function public.app_handle_new_user() to supabase_auth_admin;

alter function private.audit_change() owner to app_backend;
alter function private.touch_updated_at() owner to app_backend;
alter function private.set_created_actor() owner to app_backend;
alter function private.set_consent_actor() owner to app_backend;
alter function private.set_user_owned_actor() owner to app_backend;
alter function private.guard_created_columns() owner to app_backend;
alter function private.guard_person_user_id() owner to app_backend;
alter function private.guard_owner_membership() owner to app_backend;
alter function private.guard_invitation_update() owner to app_backend;
alter function private.guard_authorization_update() owner to app_backend;
alter function private.guard_deletion_request_update() owner to app_backend;
alter function private.guard_audit_append_only() owner to app_backend;
alter function private.guard_consents_no_update() owner to app_backend;

revoke all on all functions in schema private from public, anon, authenticated, service_role;

commit;
