-- =============================================================================
-- Local-only synthetic seed data. `supabase db reset --local` applies this
-- after the DB1 migrations. Never run it against a linked/shared project.
-- =============================================================================

insert into auth.users
  (instance_id, id, aud, role, phone, phone_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select i.id, 'b0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
       '+916000000099', now(),
       jsonb_build_object('provider', 'phone', 'providers', array['phone']),
       jsonb_build_object('name', 'Synthetic Demo'),
       now(), now()
from auth.instances as i
limit 1;

insert into public.families (id, name, created_by)
values (
  'b0000000-0000-4000-8000-000000000002',
  'Synthetic Demo Family',
  'b0000000-0000-4000-8000-000000000001'
);

insert into public.family_memberships (family_id, user_id, role, display_name)
values (
  'b0000000-0000-4000-8000-000000000002',
  'b0000000-0000-4000-8000-000000000001',
  'owner',
  'Synthetic Demo'
);

insert into public.persons
  (id, family_id, display_name, relationship, date_of_birth, sex, blood_group, created_by)
values
  ('b0000000-0000-4000-8000-000000000003',
   'b0000000-0000-4000-8000-000000000002',
   'Synthetic Adult', 'self', '1990-01-01', 'male', 'O+',
   'b0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000004',
   'b0000000-0000-4000-8000-000000000002',
   'Synthetic Child', 'child', '2019-05-15', 'female', null,
   'b0000000-0000-4000-8000-000000000001');

insert into public.reports (id, person_id, report_date, lab_name, title, created_by)
values (
  'b0000000-0000-4000-8000-000000000005',
  'b0000000-0000-4000-8000-000000000003',
  current_date - 7,
  'Synthetic Lab',
  'Complete Blood Count',
  'b0000000-0000-4000-8000-000000000001'
);

insert into public.report_results
  (id, report_id, test_name, result_value, unit, reference_range, created_by)
values
  ('b0000000-0000-4000-8000-000000000006',
   'b0000000-0000-4000-8000-000000000005',
   'Hemoglobin', '13.5', 'g/dL', '13.0-17.0',
   'b0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000007',
   'b0000000-0000-4000-8000-000000000005',
   'Platelets', '240', 'thousand/uL', '150-450',
   'b0000000-0000-4000-8000-000000000001');
