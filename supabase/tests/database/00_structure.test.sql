-- DB1 structure/grant/guard tests. Run only through supabase/tests/run-tests.sh.
begin;

create extension if not exists pgtap;
create schema tests;

create function tests.create_user(p_phone text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := gen_random_uuid();
begin
  insert into auth.users
    (instance_id, id, aud, role, phone, phone_confirmed_at,
     raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', v_user_id,
    'authenticated', 'authenticated', p_phone, now(),
    jsonb_build_object('provider', 'phone', 'providers', array['phone']),
    '{}'::jsonb, now(), now()
  );
  return v_user_id;
end
$$;

create function tests.uid_of(p_phone text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from auth.users as u where u.phone = p_phone
$$;

grant usage on schema tests to authenticated;
grant execute on function tests.uid_of(text) to authenticated;

select plan(30);

-- Every Data API-reachable or privileged application relation is FORCE RLS.
select is_empty(
  $$
  with expected(schema_name, table_name) as (
    values
      ('public', 'profiles'), ('public', 'families'),
      ('public', 'family_memberships'), ('public', 'persons'),
      ('public', 'family_invitations'), ('public', 'person_authorizations'),
      ('public', 'reports'), ('public', 'report_results'),
      ('public', 'medications'), ('public', 'conditions'), ('public', 'allergies'),
      ('public', 'consents'), ('public', 'feedback'), ('public', 'help_requests'),
      ('public', 'deletion_requests'), ('public', 'audit_events'),
      ('private', 'deleted_accounts'),
      ('outreach', 'contacts'), ('outreach', 'marketing_consents'), ('outreach', 'sms_messages')
  )
  select 1
  from expected as e
  left join pg_namespace as n on n.nspname = e.schema_name
  left join pg_class as c on c.relnamespace = n.oid and c.relname = e.table_name
  where c.oid is null or not c.relrowsecurity or not c.relforcerowsecurity
  $$,
  'all DB1 application relations have RLS enabled and forced'
);

select is_empty(
  $$select 1 from pg_policies where qual = 'true' or with_check = 'true'$$,
  'no policy uses a permissive true expression'
);
select ok(not has_schema_privilege('anon', 'public', 'USAGE'), 'anon has no public schema usage');
select ok(not has_schema_privilege('anon', 'outreach', 'USAGE'), 'anon has no outreach schema usage');
select ok(not has_schema_privilege('authenticated', 'outreach', 'USAGE'), 'authenticated has no outreach schema usage');
select ok(
  exists (select 1 from pg_roles where rolname = 'app_backend' and not rolcanlogin),
  'app_backend is no-login'
);
select ok(
  exists (select 1 from pg_roles where rolname = 'app_backend' and rolbypassrls),
  'app_backend has the explicit bypass needed by hardened helpers'
);
select ok(
  exists (select 1 from pg_roles where rolname = 'app_backend' and not rolinherit),
  'app_backend cannot inherit privileges from a future membership'
);
select is_empty(
  $$
  select 1
  from pg_auth_members as am
  join pg_roles as parent on parent.oid = am.roleid
  join pg_roles as member on member.oid = am.member
  where parent.rolname = 'app_backend' or member.rolname = 'app_backend'
  $$,
  'app_backend has no role memberships in either direction after finalization'
);
select ok(
  has_function_privilege('authenticated', 'public.app_current_user_id()', 'EXECUTE'),
  'authenticated policies can call the canonical identity wrapper'
);
select ok(
  not has_function_privilege('authenticated', 'private.request_uid()', 'EXECUTE'),
  'authenticated cannot execute the private claim parser directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.app_prepare_account_deletions(integer)', 'EXECUTE'),
  'authenticated cannot execute deletion preparation'
);
select ok(
  has_function_privilege('authenticated', 'public.app_create_family(text)', 'EXECUTE'),
  'authenticated can execute constrained family creation'
);
select ok(
  not has_function_privilege('service_role', 'public.app_create_family(text)', 'EXECUTE'),
  'service_role does not receive user-context family creation'
);
select ok(
  not has_column_privilege('authenticated', 'public.persons', 'user_id', 'UPDATE'),
  'authenticated has no UPDATE privilege on persons.user_id'
);
select ok(
  not has_table_privilege('authenticated', 'public.family_invitations', 'SELECT'),
  'authenticated cannot read invitation phone/token rows'
);
select is_empty(
  $$
  select 1 from information_schema.columns
  where table_schema = 'public'
    and table_name = 'audit_events'
    and column_name in ('meta', 'payload', 'ip_address', 'body', 'phone_e164')
  $$,
  'audit_events has no free-form or sensitive payload column'
);
select is(
  (select count(*) from pg_trigger as t
   where not t.tgisinternal and t.tgname like 'trg_%_audit'),
  18::bigint,
  'all 18 application/outreach mutable tables have an audit trigger'
);

-- Fixtures are inserted as the local test superuser; RLS applies below only
-- after SET LOCAL ROLE authenticated.
select tests.create_user('+916000000101');
select tests.create_user('+916000000102');

insert into public.families (id, name, created_by)
values (
  'c0000000-0000-4000-8000-000000000001',
  'Structure Family',
  tests.uid_of('+916000000101')
);
insert into public.family_memberships (family_id, user_id, role)
values (
  'c0000000-0000-4000-8000-000000000001',
  tests.uid_of('+916000000101'),
  'owner'
);
insert into public.persons (id, family_id, display_name, relationship, created_by)
values (
  'c0000000-0000-4000-8000-000000000002',
  'c0000000-0000-4000-8000-000000000001',
  'Structure Subject', 'self', tests.uid_of('+916000000101')
);
insert into public.reports (id, person_id, report_date, title, created_by)
values (
  'c0000000-0000-4000-8000-000000000003',
  'c0000000-0000-4000-8000-000000000002',
  '2026-08-20', 'Structure Report', tests.uid_of('+916000000101')
);
insert into public.consents (user_id, consent_type, consent_version, consent_text, status, recorded_by)
values (
  tests.uid_of('+916000000101'), 'account', 'v1', 'Synthetic consent', 'granted', tests.uid_of('+916000000101')
);
insert into public.audit_events (id, action, entity_type, entity_id)
values (
  'c0000000-0000-4000-8000-000000000004',
  'profiles.created', 'test', 'c0000000-0000-4000-8000-000000000004'
);

select throws_ok(
  $$update public.audit_events set action = 'profiles.updated' where id = 'c0000000-0000-4000-8000-000000000004'$$,
  '42501', null, 'audit event UPDATE is blocked even for an operator'
);
select throws_ok(
  $$delete from public.audit_events where id = 'c0000000-0000-4000-8000-000000000004'$$,
  '42501', null, 'audit event DELETE is blocked even for an operator'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000101')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config(
  'request.jwt.claims',
  json_build_object('sub', tests.uid_of('+916000000101'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$update public.persons set user_id = tests.uid_of('+916000000102') where id = 'c0000000-0000-4000-8000-000000000002'$$,
  '42501', null, 'client cannot link a person to an arbitrary account'
);
select throws_ok(
  $$update public.reports set created_by = tests.uid_of('+916000000102') where id = 'c0000000-0000-4000-8000-000000000003'$$,
  '42501', null, 'client cannot rewrite a record creator'
);
select throws_ok(
  $$update public.consents set status = 'withdrawn' where consent_type = 'account'$$,
  '42501', null, 'client cannot update an append-only consent'
);
select throws_ok(
  $$select * from outreach.contacts$$,
  '42501', null, 'authenticated cannot access outreach'
);
select throws_ok(
  $$insert into public.family_memberships (family_id, user_id, role) values ('c0000000-0000-4000-8000-000000000001', tests.uid_of('+916000000102'), 'owner')$$,
  '42501', null, 'client cannot create an owner membership'
);
select throws_ok(
  $$insert into public.family_invitations (family_id, phone_e164) values ('c0000000-0000-4000-8000-000000000001', '+916000000102')$$,
  '42501', null, 'client cannot create an invitation row'
);
select throws_ok(
  $$insert into public.person_authorizations (person_id, authorized_user_id, granted_via) values ('c0000000-0000-4000-8000-000000000002', tests.uid_of('+916000000102'), 'invitation')$$,
  '42501', null, 'client cannot self-approve adult access'
);
select throws_ok(
  $$insert into public.deletion_requests (user_id) values (tests.uid_of('+916000000102'))$$,
  '42501', null, 'client cannot file a deletion request for another account'
);
reset role;

select throws_ok(
  $$delete from public.family_memberships where family_id = 'c0000000-0000-4000-8000-000000000001' and role = 'owner'$$,
  '42501', null, 'owner membership cannot be removed without the trusted deletion flag'
);
select set_config('app.allow_owner_removal', 'on', true);
select lives_ok(
  $$delete from public.family_memberships where family_id = 'c0000000-0000-4000-8000-000000000001' and role = 'owner'$$,
  'trusted deletion flag permits owner removal for a controlled workflow'
);
insert into public.family_memberships (family_id, user_id, role)
values ('c0000000-0000-4000-8000-000000000001', tests.uid_of('+916000000101'), 'owner');
select set_config('app.allow_owner_removal', '', true);

select * from finish();
rollback;
