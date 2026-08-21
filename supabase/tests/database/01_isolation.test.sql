-- DB1 two-user/two-family RLS isolation suite. Run only through run-tests.sh.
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

create table tests.state (
  key text primary key,
  value text not null
);
grant usage on schema tests to authenticated;
grant execute on function tests.uid_of(text) to authenticated;
grant select, insert, update, delete on tests.state to authenticated;

select tests.create_user('+916000000201'); -- Family A owner
select tests.create_user('+916000000202'); -- Family B owner / attacker / invitee
select tests.create_user('+916000000203'); -- stale-invitation probe

insert into tests.state (key, value)
values
  ('user_a', tests.uid_of('+916000000201')::text),
  ('user_b', tests.uid_of('+916000000202')::text),
  ('user_c', tests.uid_of('+916000000203')::text);

-- Family A: one adult and one child, each medical relation populated once.
insert into public.families (id, name, created_by)
values ('a1000000-0000-4000-8000-000000000001', 'Family A', tests.uid_of('+916000000201'));
insert into public.family_memberships (family_id, user_id, role)
values ('a1000000-0000-4000-8000-000000000001', tests.uid_of('+916000000201'), 'owner');
insert into public.persons (id, family_id, display_name, relationship, created_by)
values
  ('a1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', 'A Adult', 'self', tests.uid_of('+916000000201')),
  ('a1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000001', 'A Child', 'child', tests.uid_of('+916000000201'));
insert into public.reports (id, person_id, report_date, title, created_by)
values ('a1000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000002', '2026-08-20', 'A Report', tests.uid_of('+916000000201'));
insert into public.report_results (id, report_id, test_name, result_value, created_by)
values ('a1000000-0000-4000-8000-000000000005', 'a1000000-0000-4000-8000-000000000004', 'Hemoglobin', '13.2', tests.uid_of('+916000000201'));
insert into public.medications (id, person_id, name, created_by)
values ('a1000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000002', 'Vitamin D', tests.uid_of('+916000000201'));
insert into public.conditions (id, person_id, name, created_by)
values ('a1000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000002', 'Asthma', tests.uid_of('+916000000201'));
insert into public.allergies (id, person_id, allergen, created_by)
values ('a1000000-0000-4000-8000-000000000008', 'a1000000-0000-4000-8000-000000000002', 'Penicillin', tests.uid_of('+916000000201'));

-- Family B is a separate tenant and gives B a legitimate owner context.
insert into public.families (id, name, created_by)
values ('b1000000-0000-4000-8000-000000000001', 'Family B', tests.uid_of('+916000000202'));
insert into public.family_memberships (family_id, user_id, role)
values ('b1000000-0000-4000-8000-000000000001', tests.uid_of('+916000000202'), 'owner');
insert into public.persons (id, family_id, display_name, relationship, created_by)
values ('b1000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001', 'B Adult', 'self', tests.uid_of('+916000000202'));

select plan(84);

-- T1: B cannot read A health data, including a guessed child report_result id.
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000202')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated')::text, true);

select is(public.app_current_user_id(), tests.uid_of('+916000000202'), 'T0 canonical identity accepts an authenticated non-anonymous JWT');
select set_config('request.jwt.claim.is_anonymous', 'true', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated', 'is_anonymous', true)::text, true);
select is(public.app_current_user_id(), null::uuid, 'T0 anonymous JWT has no application identity');
select is((select count(*) from public.persons), 0::bigint, 'T0 anonymous JWT cannot read health rows through authenticated-role RLS');
select set_config('request.jwt.claim.is_anonymous', 'false', true);
select set_config('request.jwt.claim.role', 'anon', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'anon', 'is_anonymous', false)::text, true);
select is(public.app_current_user_id(), null::uuid, 'T0 non-authenticated role claim is rejected');
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated', 'is_anonymous', false)::text, true);

select is((select count(*) from public.persons), 1::bigint, 'T1 B sees only B family person');
select is_empty($$select 1 from public.persons where id = 'a1000000-0000-4000-8000-000000000002'$$, 'T1 B cannot read A person');
select is_empty($$select 1 from public.reports where id = 'a1000000-0000-4000-8000-000000000004'$$, 'T1 B cannot read A report');
select is_empty($$select 1 from public.report_results where id = 'a1000000-0000-4000-8000-000000000005'$$, 'T1 B cannot read A child result by UUID');
select is_empty($$select 1 from public.medications where id = 'a1000000-0000-4000-8000-000000000006'$$, 'T1 B cannot read A medication');
select is_empty($$select 1 from public.conditions where id = 'a1000000-0000-4000-8000-000000000007'$$, 'T1 B cannot read A condition');
select is_empty($$select 1 from public.allergies where id = 'a1000000-0000-4000-8000-000000000008'$$, 'T1 B cannot read A allergy');
select is_empty($$select 1 from public.families where id = 'a1000000-0000-4000-8000-000000000001'$$, 'T1 B cannot read A family');
select is_empty($$select 1 from public.audit_events where family_id = 'a1000000-0000-4000-8000-000000000001'$$, 'T1 B cannot read A audit metadata');

-- T2: Every person-scoped health relation rejects cross-tenant INSERT and
-- makes cross-tenant UPDATE/DELETE a no-op. All later verification is as admin.
select throws_ok(
  $$insert into public.persons (family_id, display_name, relationship) values ('a1000000-0000-4000-8000-000000000001', 'B forged', 'other')$$,
  '42501', null, 'T2 person INSERT into A family is rejected'
);
select lives_ok($$update public.persons set display_name = 'B forged' where id = 'a1000000-0000-4000-8000-000000000002'$$, 'T2 person UPDATE is a no-op');
select lives_ok($$delete from public.persons where id = 'a1000000-0000-4000-8000-000000000002'$$, 'T2 person DELETE is a no-op');

select throws_ok(
  $$insert into public.reports (person_id, report_date, title) values ('a1000000-0000-4000-8000-000000000002', '2026-08-21', 'B forged')$$,
  '42501', null, 'T2 report INSERT into A person is rejected'
);
select lives_ok($$update public.reports set title = 'B forged' where id = 'a1000000-0000-4000-8000-000000000004'$$, 'T2 report UPDATE is a no-op');
select lives_ok($$delete from public.reports where id = 'a1000000-0000-4000-8000-000000000004'$$, 'T2 report DELETE is a no-op');

select throws_ok(
  $$insert into public.report_results (report_id, test_name, result_value) values ('a1000000-0000-4000-8000-000000000004', 'B forged', '0')$$,
  '42501', null, 'T2 report_result INSERT into guessed A report is rejected'
);
select lives_ok($$update public.report_results set result_value = '0' where id = 'a1000000-0000-4000-8000-000000000005'$$, 'T2 report_result UPDATE is a no-op');
select lives_ok($$delete from public.report_results where id = 'a1000000-0000-4000-8000-000000000005'$$, 'T2 report_result DELETE is a no-op');

select throws_ok(
  $$insert into public.medications (person_id, name) values ('a1000000-0000-4000-8000-000000000002', 'B forged')$$,
  '42501', null, 'T2 medication INSERT into A person is rejected'
);
select lives_ok($$update public.medications set name = 'B forged' where id = 'a1000000-0000-4000-8000-000000000006'$$, 'T2 medication UPDATE is a no-op');
select lives_ok($$delete from public.medications where id = 'a1000000-0000-4000-8000-000000000006'$$, 'T2 medication DELETE is a no-op');

select throws_ok(
  $$insert into public.conditions (person_id, name) values ('a1000000-0000-4000-8000-000000000002', 'B forged')$$,
  '42501', null, 'T2 condition INSERT into A person is rejected'
);
select lives_ok($$update public.conditions set name = 'B forged' where id = 'a1000000-0000-4000-8000-000000000007'$$, 'T2 condition UPDATE is a no-op');
select lives_ok($$delete from public.conditions where id = 'a1000000-0000-4000-8000-000000000007'$$, 'T2 condition DELETE is a no-op');

select throws_ok(
  $$insert into public.allergies (person_id, allergen) values ('a1000000-0000-4000-8000-000000000002', 'B forged')$$,
  '42501', null, 'T2 allergy INSERT into A person is rejected'
);
select lives_ok($$update public.allergies set allergen = 'B forged' where id = 'a1000000-0000-4000-8000-000000000008'$$, 'T2 allergy UPDATE is a no-op');
select lives_ok($$delete from public.allergies where id = 'a1000000-0000-4000-8000-000000000008'$$, 'T2 allergy DELETE is a no-op');

reset role;
select is((select display_name from public.persons where id = 'a1000000-0000-4000-8000-000000000002'), 'A Adult', 'T2 person unchanged');
select is((select title from public.reports where id = 'a1000000-0000-4000-8000-000000000004'), 'A Report', 'T2 report unchanged');
select is((select result_value from public.report_results where id = 'a1000000-0000-4000-8000-000000000005'), '13.2', 'T2 result unchanged');
select is((select name from public.medications where id = 'a1000000-0000-4000-8000-000000000006'), 'Vitamin D', 'T2 medication unchanged');
select is((select name from public.conditions where id = 'a1000000-0000-4000-8000-000000000007'), 'Asthma', 'T2 condition unchanged');
select is((select allergen from public.allergies where id = 'a1000000-0000-4000-8000-000000000008'), 'Penicillin', 'T2 allergy unchanged');

-- T3: B cannot self-assign a role or directly approve/link an adult.
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000202')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated')::text, true);

select throws_ok(
  $$insert into public.family_memberships (family_id, user_id, role) values ('a1000000-0000-4000-8000-000000000001', tests.uid_of('+916000000202'), 'owner')$$,
  '42501', null, 'T3 B cannot assign self owner'
);
select throws_ok(
  $$insert into public.family_memberships (family_id, user_id, role) values ('a1000000-0000-4000-8000-000000000001', tests.uid_of('+916000000202'), 'manager')$$,
  '42501', null, 'T3 B cannot assign self manager'
);
select throws_ok(
  $$select public.app_change_member_role('a1000000-0000-4000-8000-000000000001', tests.uid_of('+916000000202'), 'manager')$$,
  '42501', null, 'T3 B cannot call owner-only role change for A family'
);
select throws_ok(
  $$insert into public.person_authorizations (person_id, authorized_user_id, granted_via) values ('a1000000-0000-4000-8000-000000000003', tests.uid_of('+916000000202'), 'invitation')$$,
  '42501', null, 'T3 B cannot self-approve access to A child'
);
select throws_ok(
  $$update public.persons set user_id = tests.uid_of('+916000000202') where id = 'a1000000-0000-4000-8000-000000000003'$$,
  '42501', null, 'T3 B cannot link A child to self'
);

-- T4: A, an owner/manager, can manage a dependent and all health relations.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000201')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000201'), 'role', 'authenticated')::text, true);

select lives_ok(
  $$insert into public.reports (person_id, report_date, title) values ('a1000000-0000-4000-8000-000000000003', '2026-08-21', 'Child Report')$$,
  'T4 owner creates a child report'
);
select lives_ok(
  $$insert into public.report_results (report_id, test_name, result_value) select id, 'Height', '110' from public.reports where person_id = 'a1000000-0000-4000-8000-000000000003' and title = 'Child Report'$$,
  'T4 owner creates a child report result'
);
select lives_ok(
  $$insert into public.medications (person_id, name) values ('a1000000-0000-4000-8000-000000000003', 'Child medicine')$$,
  'T4 owner creates a child medication'
);
select lives_ok(
  $$insert into public.conditions (person_id, name) values ('a1000000-0000-4000-8000-000000000003', 'Child condition')$$,
  'T4 owner creates a child condition'
);
select lives_ok(
  $$insert into public.allergies (person_id, allergen) values ('a1000000-0000-4000-8000-000000000003', 'Child allergen')$$,
  'T4 owner creates a child allergy'
);
select lives_ok(
  $$insert into public.consents (person_id, consent_type, consent_version, consent_text, status) values ('a1000000-0000-4000-8000-000000000003', 'guardian_declaration', 'v1', 'Synthetic guardian declaration', 'granted')$$,
  'T4 owner records guardian consent for child'
);

-- T5: phone-bound adult approval creates only a view member; it cannot edit.
select lives_ok(
  $$insert into tests.state (key, value) select 'revoked_invite', public.app_invite_member('a1000000-0000-4000-8000-000000000001', '+916000000202', 'member', 'B')::text$$,
  'T5 A creates a generic invite whose returned token can be revoked'
);
select ok(
  (select public.app_revoke_invite(value::uuid) from tests.state where key = 'revoked_invite'),
  'T5 A revokes an invitation by its returned opaque token'
);
select lives_ok(
  $$insert into tests.state (key, value) select 'expired_invite', public.app_invite_member('a1000000-0000-4000-8000-000000000001', '+916000000203', 'member', 'C')::text$$,
  'T5 A creates an invitation for expiry testing'
);
select lives_ok(
  $$insert into tests.state (key, value) select 'adult_invite', public.app_invite_member('a1000000-0000-4000-8000-000000000001', '+916000000202', 'member', 'B', 'a1000000-0000-4000-8000-000000000003')::text$$,
  'T5 A creates a phone-bound adult approval invite'
);
select throws_ok(
  $$select public.app_invite_member('a1000000-0000-4000-8000-000000000001', '+916000000202', 'member', 'B duplicate', 'a1000000-0000-4000-8000-000000000003')$$,
  '23505', null, 'T5 duplicate active phone/person invitation is rejected'
);

reset role;
update public.family_invitations
set created_at = now() - interval '8 days', expires_at = now() - interval '1 day'
where token = (select value::uuid from tests.state where key = 'expired_invite');
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000202')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.phone', '+916000000202', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated', 'phone', '+916000000202')::text, true);

select is(
  (select public.app_accept_invite(value::uuid) from tests.state where key = 'revoked_invite'),
  false,
  'T5 a revoked token cannot be replayed'
);
select is(
  (select public.app_accept_invite(value::uuid) from tests.state where key = 'expired_invite'),
  false,
  'T5 an expired token cannot be replayed'
);
select ok(
  (select public.app_accept_invite(value::uuid) from tests.state where key = 'adult_invite'),
  'T5 B accepts only with matching confirmed Auth phone'
);
select is(
  (select count(*) from public.persons where id = 'a1000000-0000-4000-8000-000000000003'),
  1::bigint,
  'T5 B can view the approved child'
);
select is(
  (select count(*) from public.reports where person_id = 'a1000000-0000-4000-8000-000000000003' and title = 'Child Report'),
  1::bigint,
  'T5 B can view the approved child report'
);
select throws_ok(
  $$insert into public.reports (person_id, report_date, title) values ('a1000000-0000-4000-8000-000000000003', '2026-08-22', 'B edit')$$,
  '42501', null, 'T5 view member cannot insert a child report'
);

-- T6: revocation immediately ends the adult-only view path.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000201')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000201'), 'role', 'authenticated')::text, true);
select ok(
  public.app_revoke_person_authorization('a1000000-0000-4000-8000-000000000003', tests.uid_of('+916000000202')),
  'T6 A revokes B adult authorization'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000202')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated')::text, true);
select is_empty(
  $$select 1 from public.persons where id = 'a1000000-0000-4000-8000-000000000003'$$,
  'T6 B loses child access immediately'
);

-- T7: the owner may explicitly promote B; a manager can then manage children.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000201')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000201'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$select public.app_change_member_role('a1000000-0000-4000-8000-000000000001', tests.uid_of('+916000000202'), 'manager')$$,
  'T7 A explicitly promotes B to manager'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000202')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated')::text, true);
select is((select count(*) from public.persons), 3::bigint, 'T7 B manager sees B person and both A persons');
select lives_ok(
  $$update public.persons set display_name = 'A Child Managed' where id = 'a1000000-0000-4000-8000-000000000003'$$,
  'T7 manager updates a dependent'
);
select lives_ok(
  $$insert into public.reports (person_id, report_date, title) values ('a1000000-0000-4000-8000-000000000003', '2026-08-23', 'Manager report')$$,
  'T7 manager creates a dependent report'
);
select lives_ok(
  $$insert into tests.state (key, value) select 'stale_invite', public.app_invite_member('a1000000-0000-4000-8000-000000000001', '+916000000203', 'member', 'C')::text$$,
  'T7 B creates an invite while authorized as manager'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000201')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000201'), 'role', 'authenticated')::text, true);
select lives_ok(
  $$select public.app_change_member_role('a1000000-0000-4000-8000-000000000001', tests.uid_of('+916000000202'), 'member')$$,
  'T7 owner demotes B and invalidates tokens created under manager authority'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000203')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.phone', '+916000000203', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000203'), 'role', 'authenticated', 'phone', '+916000000203')::text, true);
select is(
  (select public.app_accept_invite(value::uuid) from tests.state where key = 'stale_invite'),
  false,
  'T7 invite from a demoted manager cannot be replayed'
);
reset role;
select is(
  (select count(*) from public.family_memberships where family_id = 'a1000000-0000-4000-8000-000000000001' and user_id = tests.uid_of('+916000000203')),
  0::bigint,
  'T7 stale invite creates no membership'
);

-- A failed SQL purge rolls back its inner subtransaction. The requester can
-- cancel instead of remaining permanently write-locked while operations triage.
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000203')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.phone', '+916000000203', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000203'), 'role', 'authenticated', 'phone', '+916000000203')::text, true);
select ok(public.app_request_account_deletion() is not null, 'T7 C creates a deletion request');
reset role;
update public.deletion_requests set status = 'failed' where user_id = tests.uid_of('+916000000203');
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000203')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000203'), 'role', 'authenticated')::text, true);
select ok(public.app_cancel_account_deletion(), 'T7 a failed deletion request can be cancelled safely');

-- T8: two-phase deletion locks B writes, purges app data, then records the
-- Auth Admin completion. Direct auth.users DELETE below simulates the Admin API
-- in local pgTAP only; production server code must use deleteUser().
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', tests.uid_of('+916000000202')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', tests.uid_of('+916000000202'), 'role', 'authenticated')::text, true);
select ok(public.app_request_account_deletion() is not null, 'T8 B requests account deletion');
select throws_ok(
  $$insert into public.reports (person_id, report_date, title) values ('b1000000-0000-4000-8000-000000000002', '2026-08-24', 'Post-delete request write')$$,
  '42501', null, 'T8 deletion request blocks B health writes immediately'
);

reset role;
select is(
  (select count(*) from public.app_prepare_account_deletions(20)),
  1::bigint,
  'T8 service preparation purges one requested account'
);
select is(
  (select count(*) from auth.users where id = (select value::uuid from tests.state where key = 'user_b')),
  1::bigint,
  'T8 database preparation intentionally leaves Auth deletion to Auth Admin API'
);
select is(
  (select count(*) from private.deleted_accounts where user_id = (select value::uuid from tests.state where key = 'user_b')),
  1::bigint,
  'T8 durable private deletion ledger exists'
);
select is(
  (select count(*) from public.families where id = 'b1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'T8 B-owned family is purged'
);
select is(
  (select count(*) from public.family_memberships where family_id = 'a1000000-0000-4000-8000-000000000001' and user_id = (select value::uuid from tests.state where key = 'user_b')),
  0::bigint,
  'T8 B membership in A is purged'
);
select is(
  (select count(*) from public.persons where id = 'a1000000-0000-4000-8000-000000000003'),
  1::bigint,
  'T8 A child remains after B deletion'
);
select is(
  (select count(*) from public.persons where id = 'b1000000-0000-4000-8000-000000000002'),
  0::bigint,
  'T8 B family person is gone with B family'
);
select is(
  (select count(*) from public.app_pending_auth_deletions(20)),
  1::bigint,
  'T8 service job can retrieve pending Auth deletion'
);
select lives_ok(
  $$delete from auth.users where id = (select value::uuid from tests.state where key = 'user_b')$$,
  'T8 local test simulates successful Auth Admin deletion'
);
select ok(
  public.app_mark_account_auth_deleted((select value::uuid from tests.state where key = 'user_b')),
  'T8 service records completed Auth deletion'
);
select ok(
  (select auth_deleted_at is not null from private.deleted_accounts where user_id = (select value::uuid from tests.state where key = 'user_b')),
  'T8 deletion proof survives after Auth row removal'
);

select * from finish();
rollback;
