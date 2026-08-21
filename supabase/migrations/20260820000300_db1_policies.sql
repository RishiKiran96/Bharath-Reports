-- =============================================================================
-- DB1 baseline 4/5 — deny-by-default RLS policies
--
-- Every application table is RLS-enabled and FORCE RLS. No policy is granted
-- to anon. Operations without an explicit policy below are intentionally
-- denied; privileged membership/invite/authorization/deletion mutation uses
-- the constrained SECURITY DEFINER RPCs from baseline 2/5.
-- =============================================================================

begin;

alter table public.profiles              enable row level security;
alter table public.families              enable row level security;
alter table public.family_memberships    enable row level security;
alter table public.persons               enable row level security;
alter table public.family_invitations    enable row level security;
alter table public.person_authorizations enable row level security;
alter table public.reports               enable row level security;
alter table public.report_results        enable row level security;
alter table public.medications           enable row level security;
alter table public.conditions            enable row level security;
alter table public.allergies             enable row level security;
alter table public.consents              enable row level security;
alter table public.feedback              enable row level security;
alter table public.help_requests         enable row level security;
alter table public.deletion_requests     enable row level security;
alter table public.audit_events          enable row level security;
alter table private.deleted_accounts     enable row level security;
alter table outreach.contacts            enable row level security;
alter table outreach.marketing_consents  enable row level security;
alter table outreach.sms_messages        enable row level security;

alter table public.profiles              force row level security;
alter table public.families              force row level security;
alter table public.family_memberships    force row level security;
alter table public.persons               force row level security;
alter table public.family_invitations    force row level security;
alter table public.person_authorizations force row level security;
alter table public.reports               force row level security;
alter table public.report_results        force row level security;
alter table public.medications           force row level security;
alter table public.conditions            force row level security;
alter table public.allergies             force row level security;
alter table public.consents              force row level security;
alter table public.feedback              force row level security;
alter table public.help_requests         force row level security;
alter table public.deletion_requests     force row level security;
alter table public.audit_events          force row level security;
alter table private.deleted_accounts     force row level security;
alter table outreach.contacts            force row level security;
alter table outreach.marketing_consents  force row level security;
alter table outreach.sms_messages        force row level security;

-- ---------------------------------------------------------------------------
-- Profile: Auth creates it; the authenticated user may only read/edit it.
-- ---------------------------------------------------------------------------

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = public.app_current_user_id());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = public.app_current_user_id() and not public.app_has_active_deletion_request())
  with check (id = public.app_current_user_id() and not public.app_has_active_deletion_request());

-- ---------------------------------------------------------------------------
-- Family and membership shape
-- ---------------------------------------------------------------------------

create policy families_select_member on public.families
  for select to authenticated
  using (public.app_is_family_member(id));

-- Family creation/deletion stays in app_create_family/app_delete_family. Only
-- an owner can rename a family through the ordinary user-context table path.
create policy families_update_owner on public.families
  for update to authenticated
  using (
    public.app_has_family_role(id, array['owner']::text[])
    and not public.app_has_active_deletion_request()
  )
  with check (
    public.app_has_family_role(id, array['owner']::text[])
    and not public.app_has_active_deletion_request()
  );

-- Members see their own membership; owner/manager can enumerate a family.
-- There are no client INSERT/UPDATE/DELETE policies on this privilege table.
create policy family_memberships_select_limited on public.family_memberships
  for select to authenticated
  using (
    user_id = public.app_current_user_id()
    or public.app_has_family_role(family_id, array['owner', 'manager']::text[])
  );

-- Invitation rows contain a phone/token and are not readable through Data API.
-- There are no family_invitations policies; app_* RPCs are the sole path.

-- An authorized adult can see their own authorization proof; managers can see
-- proofs for a person they manage. No client mutation policy exists.
create policy person_authorizations_select_limited on public.person_authorizations
  for select to authenticated
  using (
    authorized_user_id = public.app_current_user_id()
    or public.app_is_person_manager(person_id)
  );

-- ---------------------------------------------------------------------------
-- Person and health data. Manager means owner/manager membership. Viewer means
-- manager, active authorization, or the auth identity linked to the person.
-- ---------------------------------------------------------------------------

create policy persons_select_viewer on public.persons
  for select to authenticated
  using (public.app_is_person_viewer(id));

create policy persons_insert_manager on public.persons
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(family_id)
    and created_by = public.app_current_user_id()
    and user_id is null
  );

create policy persons_update_manager on public.persons
  for update to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(id)
  )
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(id)
  );

create policy persons_delete_manager on public.persons
  for delete to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(id)
  );

create policy reports_select_viewer on public.reports
  for select to authenticated
  using (public.app_is_person_viewer(person_id));

create policy reports_insert_manager on public.reports
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
    and created_by = public.app_current_user_id()
  );

create policy reports_update_manager on public.reports
  for update to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  )
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

create policy reports_delete_manager on public.reports
  for delete to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

-- Child rows resolve permission through report -> person. A guessed report_id
-- from another family cannot satisfy either predicate.
create policy report_results_select_viewer on public.report_results
  for select to authenticated
  using (public.app_is_report_viewer(report_id));

create policy report_results_insert_manager on public.report_results
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_report_editor(report_id)
    and created_by = public.app_current_user_id()
  );

create policy report_results_update_manager on public.report_results
  for update to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_report_editor(report_id)
  )
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_report_editor(report_id)
  );

create policy report_results_delete_manager on public.report_results
  for delete to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_report_editor(report_id)
  );

create policy medications_select_viewer on public.medications
  for select to authenticated
  using (public.app_is_person_viewer(person_id));

create policy medications_insert_manager on public.medications
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
    and created_by = public.app_current_user_id()
  );

create policy medications_update_manager on public.medications
  for update to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  )
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

create policy medications_delete_manager on public.medications
  for delete to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

create policy conditions_select_viewer on public.conditions
  for select to authenticated
  using (public.app_is_person_viewer(person_id));

create policy conditions_insert_manager on public.conditions
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
    and created_by = public.app_current_user_id()
  );

create policy conditions_update_manager on public.conditions
  for update to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  )
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

create policy conditions_delete_manager on public.conditions
  for delete to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

create policy allergies_select_viewer on public.allergies
  for select to authenticated
  using (public.app_is_person_viewer(person_id));

create policy allergies_insert_manager on public.allergies
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
    and created_by = public.app_current_user_id()
  );

create policy allergies_update_manager on public.allergies
  for update to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  )
  with check (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

create policy allergies_delete_manager on public.allergies
  for delete to authenticated
  using (
    not public.app_has_active_deletion_request()
    and public.app_is_person_manager(person_id)
  );

-- ---------------------------------------------------------------------------
-- Consent, support, lifecycle, and audit
-- ---------------------------------------------------------------------------

create policy consents_select_limited on public.consents
  for select to authenticated
  using (
    user_id = public.app_current_user_id()
    or (person_id is not null and public.app_is_person_manager(person_id))
  );

create policy consents_insert_own on public.consents
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and user_id = public.app_current_user_id()
    and recorded_by = public.app_current_user_id()
    and (person_id is null or public.app_is_person_manager(person_id))
  );

-- No client UPDATE/DELETE policy: consent is append-only.

create policy feedback_select_own on public.feedback
  for select to authenticated
  using (user_id = public.app_current_user_id());

create policy feedback_insert_own on public.feedback
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and user_id = public.app_current_user_id()
  );

create policy help_requests_select_own on public.help_requests
  for select to authenticated
  using (user_id = public.app_current_user_id());

create policy help_requests_insert_own on public.help_requests
  for insert to authenticated
  with check (
    not public.app_has_active_deletion_request()
    and user_id = public.app_current_user_id()
  );

-- Requests are read-only to the requester. Request/cancel/process transitions
-- are constrained RPC operations, so client cannot target another user.
create policy deletion_requests_select_own on public.deletion_requests
  for select to authenticated
  using (user_id = public.app_current_user_id());

-- Audit data contains only IDs/action/timestamps. Family managers can inspect
-- their family metadata; actors can inspect events they themselves caused.
create policy audit_events_select_limited on public.audit_events
  for select to authenticated
  using (
    actor_user_id = public.app_current_user_id()
    or (
      family_id is not null
      and public.app_has_family_role(family_id, array['owner', 'manager']::text[])
    )
  );

-- private.deleted_accounts and all outreach tables intentionally have NO
-- policies. They remain denied under FORCE RLS; only trusted no-login code or
-- service_role (for outreach) can bypass RLS with explicit grants in 5/5.

commit;
