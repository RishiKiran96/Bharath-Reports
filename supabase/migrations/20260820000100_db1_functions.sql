-- =============================================================================
-- DB1 baseline 2/5 — hardened permission helpers and privileged RPCs
--
-- Every SECURITY DEFINER function has an empty, fixed search_path and fully
-- qualified application references. Ownership is transferred to the no-login
-- app_backend role before this migration commits; client execute grants wait
-- until baseline 5/5.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Verified PostgREST request claims for SECURITY DEFINER code.
--
-- Supabase's auth schema is owned by supabase_admin; the migration role cannot
-- delegate schema USAGE to a custom function-owner role. Read the verified JWT
-- claims that PostgREST places in transaction-local settings instead. Browser
-- callers cannot choose these settings: PostgREST derives them from the signed
-- access token. Tests set the same request.jwt.claims fixture explicitly.
-- ---------------------------------------------------------------------------

create or replace function private.request_uid()
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  with claims as (
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb as value
  )
  select case
    when coalesce(
           nullif(current_setting('request.jwt.claim.role', true), ''),
           claims.value ->> 'role'
         ) = 'authenticated'
     and lower(coalesce(
           nullif(current_setting('request.jwt.claim.is_anonymous', true), ''),
           claims.value ->> 'is_anonymous',
           'false'
         )) <> 'true'
    then coalesce(
           nullif(current_setting('request.jwt.claim.sub', true), ''),
           claims.value ->> 'sub'
         )::uuid
    else null
  end
  from claims
$$;

create or replace function private.request_phone()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case when private.request_uid() is not null then coalesce(
    nullif(current_setting('request.jwt.claim.phone', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'phone'
  ) end
$$;

-- RLS policies use the same canonical identity derivation as privileged RPCs.
-- This public wrapper reveals only the caller's own signed subject claim.
create or replace function public.app_current_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid()
$$;

-- ---------------------------------------------------------------------------
-- Internal audit writer (no client execute grant)
-- ---------------------------------------------------------------------------

create or replace function audit.record(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_family_id uuid default null,
  p_actor_user_id uuid default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_events (actor_user_id, action, entity_type, entity_id, family_id)
  values (coalesce(p_actor_user_id, private.request_uid()), p_action, p_entity_type, p_entity_id, p_family_id);
end
$$;

-- ---------------------------------------------------------------------------
-- Permission predicates derive the caller from PostgREST's verified request
-- claims instead of accepting a caller-supplied user id.
-- ---------------------------------------------------------------------------

create or replace function public.app_is_family_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid() is not null
     and exists (
       select 1
       from public.family_memberships as m
       where m.family_id = p_family_id
         and m.user_id = private.request_uid()
     )
$$;

create or replace function public.app_has_family_role(p_family_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid() is not null
     and exists (
       select 1
       from public.family_memberships as m
       where m.family_id = p_family_id
         and m.user_id = private.request_uid()
         and m.role = any(p_roles)
     )
$$;

create or replace function public.app_is_person_manager(p_person_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid() is not null
     and exists (
       select 1
       from public.persons as p
       join public.family_memberships as m on m.family_id = p.family_id
       where p.id = p_person_id
         and m.user_id = private.request_uid()
         and m.role in ('owner', 'manager')
     )
$$;

create or replace function public.app_is_person_viewer(p_person_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid() is not null
     and exists (
       select 1
       from public.persons as p
       left join public.family_memberships as m
         on m.family_id = p.family_id
        and m.user_id = private.request_uid()
        and m.role in ('owner', 'manager')
       left join public.person_authorizations as a
         on a.person_id = p.id
        and a.authorized_user_id = private.request_uid()
        and a.revoked_at is null
       where p.id = p_person_id
         and (m.id is not null or a.id is not null or p.user_id = private.request_uid())
     )
$$;

create or replace function public.app_is_report_viewer(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid() is not null
     and exists (
       select 1
       from public.reports as r
       join public.persons as p on p.id = r.person_id
       left join public.family_memberships as m
         on m.family_id = p.family_id
        and m.user_id = private.request_uid()
        and m.role in ('owner', 'manager')
       left join public.person_authorizations as a
         on a.person_id = p.id
        and a.authorized_user_id = private.request_uid()
        and a.revoked_at is null
       where r.id = p_report_id
         and (m.id is not null or a.id is not null or p.user_id = private.request_uid())
     )
$$;

create or replace function public.app_is_report_editor(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid() is not null
     and exists (
       select 1
       from public.reports as r
       join public.persons as p on p.id = r.person_id
       join public.family_memberships as m on m.family_id = p.family_id
       where r.id = p_report_id
         and m.user_id = private.request_uid()
         and m.role in ('owner', 'manager')
     )
$$;

-- Once a deletion request exists, user-context writes stop immediately. The
-- user may cancel only while it is still `requested`; after processing begins,
-- the deletion job is the sole mutation path.
create or replace function public.app_has_active_deletion_request()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.request_uid() is not null
     and exists (
       select 1
       from public.deletion_requests as r
       where r.user_id = private.request_uid()
         and r.status in ('requested', 'processing', 'data_purged', 'failed')
     )
$$;

-- ---------------------------------------------------------------------------
-- User-context RPCs. These are safe to invoke with a user's JWT. They never
-- accept an owner id or authorize from mutable JWT metadata.
-- ---------------------------------------------------------------------------

create or replace function public.app_create_family(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_family_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;

  insert into public.families (name)
  values (btrim(p_name))
  returning id into v_family_id;

  insert into public.family_memberships (family_id, user_id, role, display_name)
  values (
    v_family_id,
    v_user_id,
    'owner',
    coalesce(nullif((select p.display_name from public.profiles as p where p.id = v_user_id), ''), '')
  );

  return v_family_id;
end
$$;

-- Manager may invite a view-only member. Only the owner may invite a manager.
-- The raw token is returned once to the caller that creates it; it is never
-- readable from a table endpoint, and delivery must happen in trusted server
-- code with the SMS provider credential.
create or replace function public.app_invite_member(
  p_family_id uuid,
  p_phone_e164 text,
  p_role text default 'member',
  p_display_name text default '',
  p_person_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_token uuid := gen_random_uuid();
  v_phone_e164 text := btrim(coalesce(p_phone_e164, ''));
  v_linked_user_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('member', 'manager') then
    raise exception 'role must be member or manager' using errcode = '22023';
  end if;
  if v_phone_e164 !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'phone must be canonical Indian E.164' using errcode = '22023';
  end if;

  if p_role = 'manager' then
    if not public.app_has_family_role(p_family_id, array['owner']::text[]) then
      raise exception 'only the family owner can invite a manager' using errcode = '42501';
    end if;
  elsif not public.app_has_family_role(p_family_id, array['owner', 'manager']::text[]) then
    raise exception 'only a family owner or manager can invite a member' using errcode = '42501';
  end if;

  if p_person_id is not null then
    if not public.app_is_person_manager(p_person_id) then
      raise exception 'you do not manage that person' using errcode = '42501';
    end if;

    select p.user_id into v_linked_user_id
    from public.persons as p
    where p.id = p_person_id and p.family_id = p_family_id
    for update;

    if not found then
      raise exception 'person does not belong to this family' using errcode = '22023';
    end if;
    if v_linked_user_id is not null then
      raise exception 'person is already linked to an account' using errcode = '22023';
    end if;
  end if;

  -- Expired rows are operational residue, not history. Remove a matching row
  -- before the uniqueness guard evaluates the new active invitation.
  delete from public.family_invitations
  where family_id = p_family_id
    and phone_e164 = v_phone_e164
    and person_id is not distinct from p_person_id
    and expires_at <= now();

  insert into public.family_invitations
    (token, family_id, phone_e164, role, display_name, person_id, created_by)
  values
    (v_token, p_family_id, v_phone_e164, p_role, btrim(coalesce(p_display_name, '')), p_person_id, v_user_id);

  return v_token;
end
$$;

-- The token alone is insufficient: the caller must have a confirmed Auth phone
-- that exactly equals the invite's canonical E.164 phone. Acceptance never
-- changes an already-existing membership role, preventing role escalation.
create or replace function public.app_accept_invite(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_phone_e164 text;
  v_linked_user_id uuid;
  v_invitation public.family_invitations%rowtype;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;

  select * into v_invitation
  from public.family_invitations
  where token = p_token and expires_at > now()
  for update;

  if not found then
    return false;
  end if;

  -- An invitation loses authority when its creator is removed, demoted, or
  -- starts deletion. Delete it rather than permitting stale privilege replay.
  if v_invitation.created_by is null
     or not exists (
       select 1
       from public.family_memberships as m
       where m.family_id = v_invitation.family_id
         and m.user_id = v_invitation.created_by
         and m.role in ('owner', 'manager')
     )
     or exists (
       select 1
       from public.deletion_requests as d
       where d.user_id = v_invitation.created_by
         and d.status in ('requested', 'processing', 'data_purged', 'failed')
     ) then
    delete from public.family_invitations where id = v_invitation.id;
    return false;
  end if;

  -- A Supabase phone-auth access token is issued only after Auth verifies the
  -- OTP. Compare its signed phone claim to the invitation target; never query
  -- or mutate the protected auth schema from application-owned DB code.
  v_phone_e164 := private.request_phone();

  if v_phone_e164 is null
     or v_phone_e164 is distinct from v_invitation.phone_e164 then
    raise exception 'this invitation was sent to a different verified phone' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.family_memberships as m
    where m.family_id = v_invitation.family_id and m.user_id = v_user_id
  ) then
    insert into public.family_memberships (family_id, user_id, role, display_name)
    values (v_invitation.family_id, v_user_id, v_invitation.role, v_invitation.display_name);
  end if;

  if v_invitation.person_id is not null then
    select p.user_id into v_linked_user_id
    from public.persons as p
    where p.id = v_invitation.person_id
      and p.family_id = v_invitation.family_id
    for update;

    if not found then
      raise exception 'invited person no longer exists' using errcode = 'P0002';
    end if;
    if v_linked_user_id is not null and v_linked_user_id <> v_user_id then
      raise exception 'person is already linked to a different account' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.persons as p
      where p.user_id = v_user_id and p.id <> v_invitation.person_id
    ) then
      raise exception 'account is already linked to a different person' using errcode = '22023';
    end if;

    update public.persons
    set user_id = v_user_id
    where id = v_invitation.person_id;

    insert into public.person_authorizations (person_id, authorized_user_id, granted_via)
    values (v_invitation.person_id, v_user_id, 'invitation')
    on conflict (person_id, authorized_user_id) do update
      set granted_via = 'invitation', granted_at = now(), revoked_at = null;
  end if;

  -- Delete every same-family invite for the verified phone. This prevents a
  -- second pending token from replaying a stale role or person link.
  delete from public.family_invitations
  where family_id = v_invitation.family_id
    and phone_e164 = v_invitation.phone_e164;
  return true;
end
$$;

-- Creation returns the opaque token, so revocation accepts that same token.
create or replace function public.app_revoke_invite(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_family_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;

  select i.family_id into v_family_id
  from public.family_invitations as i
  where i.token = p_token
  for update;

  if not found then
    return false;
  end if;
  if not public.app_has_family_role(v_family_id, array['owner', 'manager']::text[]) then
    raise exception 'only a family owner or manager can revoke an invitation' using errcode = '42501';
  end if;

  delete from public.family_invitations where token = p_token;
  return true;
end
$$;

-- Owner-only change between member and manager. Owner promotion/transfer is
-- intentionally unsupported in V1.
create or replace function public.app_change_member_role(
  p_family_id uuid,
  p_member_user_id uuid,
  p_new_role text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_current_role text;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  if not public.app_has_family_role(p_family_id, array['owner']::text[]) then
    raise exception 'only the family owner can change member roles' using errcode = '42501';
  end if;
  if p_new_role is null or p_new_role not in ('member', 'manager') then
    raise exception 'role must be member or manager' using errcode = '22023';
  end if;

  select m.role into v_current_role
  from public.family_memberships as m
  where m.family_id = p_family_id and m.user_id = p_member_user_id
  for update;

  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  if v_current_role = 'owner' then
    raise exception 'owner transfer is not supported' using errcode = '42501';
  end if;

  update public.family_memberships
  set role = p_new_role
  where family_id = p_family_id and user_id = p_member_user_id;

  -- Tokens created under the member's previous authority do not survive a
  -- role transition. A legitimate invitation can be recreated explicitly.
  delete from public.family_invitations
  where family_id = p_family_id and created_by = p_member_user_id;
end
$$;

create or replace function public.app_remove_member(
  p_family_id uuid,
  p_member_user_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_current_role text;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  if not public.app_has_family_role(p_family_id, array['owner']::text[]) then
    raise exception 'only the family owner can remove a member' using errcode = '42501';
  end if;

  select m.role into v_current_role
  from public.family_memberships as m
  where m.family_id = p_family_id and m.user_id = p_member_user_id
  for update;

  if not found then
    return false;
  end if;
  if v_current_role = 'owner' then
    raise exception 'the owner cannot be removed' using errcode = '42501';
  end if;

  update public.person_authorizations as a
  set revoked_at = now()
  where a.authorized_user_id = p_member_user_id
    and a.revoked_at is null
    and exists (
      select 1 from public.persons as p
      where p.id = a.person_id and p.family_id = p_family_id
    );

  update public.persons
  set user_id = null
  where family_id = p_family_id and user_id = p_member_user_id;

  -- Fail closed: phone-to-user mapping belongs to protected Auth, so SQL cannot
  -- identify only this member's pending target tokens. Revoke all family
  -- invitations and require managers to recreate any still-intended invite.
  delete from public.family_invitations where family_id = p_family_id;

  delete from public.family_memberships
  where family_id = p_family_id and user_id = p_member_user_id;
  return true;
end
$$;

create or replace function public.app_revoke_person_authorization(
  p_person_id uuid,
  p_authorized_user_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_family_id uuid;
  v_changed boolean := false;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;

  select p.family_id into v_family_id
  from public.persons as p
  where p.id = p_person_id;

  if not found then
    return false;
  end if;
  if not public.app_has_family_role(v_family_id, array['owner', 'manager']::text[]) then
    raise exception 'only a family owner or manager can revoke access' using errcode = '42501';
  end if;

  update public.person_authorizations
  set revoked_at = now()
  where person_id = p_person_id
    and authorized_user_id = p_authorized_user_id
    and revoked_at is null;
  v_changed := found;

  update public.persons
  set user_id = null
  where id = p_person_id and user_id = p_authorized_user_id;

  return v_changed;
end
$$;

create or replace function public.app_delete_family(p_family_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.request_uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  if not public.app_has_family_role(p_family_id, array['owner']::text[]) then
    raise exception 'only the family owner can delete a family' using errcode = '42501';
  end if;

  perform set_config('app.allow_owner_removal', 'on', true);
  delete from public.families where id = p_family_id;
end
$$;

create or replace function public.app_request_account_deletion()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
  v_request_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if public.app_has_active_deletion_request() then
    raise exception 'an account deletion request is already active' using errcode = '23505';
  end if;

  insert into public.deletion_requests (user_id)
  values (v_user_id)
  returning id into v_request_id;

  return v_request_id;
end
$$;

create or replace function public.app_cancel_account_deletion()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.request_uid();
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  update public.deletion_requests
  set status = 'cancelled'
  where user_id = v_user_id and status in ('requested', 'failed');

  return found;
end
$$;

-- ---------------------------------------------------------------------------
-- Service-only deletion and invitation housekeeping RPCs.
--
-- These are called only by a trusted server job using service_role. The job
-- must call this function FIRST, then Supabase Auth Admin deleteUser(), then
-- app_mark_account_auth_deleted(). No user-context request ever uses a service
-- key or receives execute privilege on these functions.
-- ---------------------------------------------------------------------------

create or replace function public.app_prepare_account_deletions(p_limit integer default 20)
returns table (account_user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.deletion_requests%rowtype;
  v_owned_family_count integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'p_limit must be between 1 and 100' using errcode = '22023';
  end if;

  perform set_config('app.allow_owner_removal', 'on', true);

  for v_request in
    select *
    from public.deletion_requests
    where status in ('requested', 'failed')
    order by created_at
    limit p_limit
    for update skip locked
  loop
    begin
      update public.deletion_requests
      set status = 'processing'
      where id = v_request.id;

      with deleted_families as (
        delete from public.families as f
        using public.family_memberships as m
        where f.id = m.family_id
          and m.user_id = v_request.user_id
          and m.role = 'owner'
        returning f.id
      )
      select count(*) into v_owned_family_count from deleted_families;

      -- The requester's linked person in a shared family is their own health
      -- subject, so purge it too. Records created by the requester for someone
      -- else remain with that person but lose the creator reference below.
      delete from public.persons where user_id = v_request.user_id;
      delete from public.person_authorizations where authorized_user_id = v_request.user_id;
      delete from public.family_invitations where created_by = v_request.user_id;
      delete from public.family_memberships where user_id = v_request.user_id;
      delete from public.consents where user_id = v_request.user_id;
      delete from public.feedback where user_id = v_request.user_id;
      delete from public.help_requests where user_id = v_request.user_id;
      delete from public.profiles where id = v_request.user_id;

      -- Scrub remaining app-side links before the Auth Admin API removes the
      -- identity. Audit actor references deliberately remain soft references.
      update public.families set created_by = null where created_by = v_request.user_id;
      update public.persons set created_by = null where created_by = v_request.user_id;
      update public.reports set created_by = null where created_by = v_request.user_id;
      update public.report_results set created_by = null where created_by = v_request.user_id;
      update public.medications set created_by = null where created_by = v_request.user_id;
      update public.conditions set created_by = null where created_by = v_request.user_id;
      update public.allergies set created_by = null where created_by = v_request.user_id;
      update public.consents set recorded_by = null where recorded_by = v_request.user_id;

      insert into private.deleted_accounts
        (user_id, requested_at, data_purged_at, owned_family_count)
      values
        (v_request.user_id, v_request.created_at, now(), v_owned_family_count)
      on conflict (user_id) do update
        set requested_at = excluded.requested_at,
            data_purged_at = excluded.data_purged_at,
            owned_family_count = excluded.owned_family_count;

      update public.deletion_requests
      set status = 'data_purged'
      where id = v_request.id;

      perform audit.record('deletion.data_purged', 'account', v_request.user_id);
      account_user_id := v_request.user_id;
      return next;
    exception when others then
      -- Do not persist SQLERRM: database error messages can contain user data.
      -- The failed request remains an explicit support/remediation queue item.
      update public.deletion_requests
      set status = 'failed'
      where id = v_request.id;
      perform audit.record('deletion.failed', 'account', v_request.user_id);
    end;
  end loop;
end
$$;

create or replace function public.app_pending_auth_deletions(p_limit integer default 20)
returns table (account_user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'p_limit must be between 1 and 100' using errcode = '22023';
  end if;

  return query
    select d.user_id
    from private.deleted_accounts as d
    where d.auth_deleted_at is null
    order by d.data_purged_at
    limit p_limit;
end
$$;

-- The trusted worker calls this only after Auth Admin deleteUser() reports
-- success (or an idempotent "already absent" result). The service boundary is
-- responsible for that assertion; application-owned SQL does not read auth.users.
create or replace function public.app_mark_account_auth_deleted(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'user id is required' using errcode = '22023';
  end if;
  update private.deleted_accounts
  set auth_deleted_at = coalesce(auth_deleted_at, now())
  where user_id = p_user_id;

  if not found then
    return false;
  end if;

  perform audit.record('deletion.auth_deleted', 'account', p_user_id);
  return true;
end
$$;

-- Delete, rather than merely mark, expired invitation phone/token rows.
create or replace function public.app_purge_expired_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted_count integer;
begin
  delete from public.family_invitations where expires_at <= now();
  get diagnostics v_deleted_count = row_count;
  return v_deleted_count;
end
$$;

-- Auth hook: creates a non-sensitive profile row at signup. The Auth server
-- calls this trigger; user metadata is only a display-name hint, never used
-- for authorization.
create or replace function public.app_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(left(new.raw_user_meta_data ->> 'name', 80), ''), ''))
  on conflict (id) do nothing;
  return new;
end
$$;

-- Transfer definer functions out of the migration superuser before this
-- migration commits. app_backend has CREATE temporarily from baseline 1/5;
-- baseline 5/5 removes it after all ownership changes are complete.
alter function private.request_uid() owner to app_backend;
alter function private.request_phone() owner to app_backend;
alter function public.app_current_user_id() owner to app_backend;
alter function audit.record(text, text, uuid, uuid, uuid) owner to app_backend;
alter function public.app_is_family_member(uuid) owner to app_backend;
alter function public.app_has_family_role(uuid, text[]) owner to app_backend;
alter function public.app_is_person_manager(uuid) owner to app_backend;
alter function public.app_is_person_viewer(uuid) owner to app_backend;
alter function public.app_is_report_viewer(uuid) owner to app_backend;
alter function public.app_is_report_editor(uuid) owner to app_backend;
alter function public.app_has_active_deletion_request() owner to app_backend;
alter function public.app_create_family(text) owner to app_backend;
alter function public.app_invite_member(uuid, text, text, text, uuid) owner to app_backend;
alter function public.app_accept_invite(uuid) owner to app_backend;
alter function public.app_revoke_invite(uuid) owner to app_backend;
alter function public.app_change_member_role(uuid, uuid, text) owner to app_backend;
alter function public.app_remove_member(uuid, uuid) owner to app_backend;
alter function public.app_revoke_person_authorization(uuid, uuid) owner to app_backend;
alter function public.app_delete_family(uuid) owner to app_backend;
alter function public.app_request_account_deletion() owner to app_backend;
alter function public.app_cancel_account_deletion() owner to app_backend;
alter function public.app_prepare_account_deletions(integer) owner to app_backend;
alter function public.app_pending_auth_deletions(integer) owner to app_backend;
alter function public.app_mark_account_auth_deleted(uuid) owner to app_backend;
alter function public.app_purge_expired_invitations() owner to app_backend;
alter function public.app_handle_new_user() owner to app_backend;

-- Keep the Auth profile hook usable when baseline 3/5 installs its trigger,
-- without exposing any application RPC to a client role between migrations.
grant insert on public.profiles, public.audit_events to app_backend;

-- No client can execute a function during the intermediate migration state.
revoke all on all functions in schema audit from public, anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated, service_role;

commit;
