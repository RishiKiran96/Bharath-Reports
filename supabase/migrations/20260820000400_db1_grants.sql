-- =============================================================================
-- DB1 baseline 5/5 — explicit grants and final privilege lockdown
--
-- The final state is deny-by-default. `authenticated` receives only the
-- columns and RPCs needed by RLS; `service_role` receives only service-only
-- deletion/housekeeping RPCs plus separate outreach tables. No user-context
-- CRUD path needs or receives service_role.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Schema boundaries
-- ---------------------------------------------------------------------------

revoke all on schema public from public, anon, authenticated, service_role;
revoke all on schema audit from public, anon, authenticated, service_role;
revoke all on schema private from public, anon, authenticated, service_role;
revoke all on schema outreach from public, anon, authenticated;

grant usage on schema public to authenticated, service_role, app_backend, supabase_auth_admin;
grant usage on schema audit to app_backend;
grant usage on schema private to app_backend;
grant usage on schema outreach to service_role;

-- app_backend temporarily needed CREATE only to accept function ownership in
-- earlier baseline files. It remains no-login and now has no schema DDL grant.
revoke create on schema public, audit, private from app_backend;

-- ---------------------------------------------------------------------------
-- Tables: revoke broad defaults, then grant exact paths
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from public, anon, authenticated, service_role;
revoke all on all tables in schema private from public, anon, authenticated, service_role;
revoke all on all tables in schema outreach from public, anon, authenticated;

-- Browser/user JWT paths (all still constrained by FORCE RLS policies).
grant select on public.profiles to authenticated;
grant update (display_name, language) on public.profiles to authenticated;

grant select on public.families to authenticated;
grant update (name) on public.families to authenticated;

grant select on public.family_memberships to authenticated;

grant select on public.person_authorizations to authenticated;

grant select on public.persons to authenticated;
grant insert (family_id, display_name, relationship, date_of_birth, sex, blood_group)
  on public.persons to authenticated;
grant update (display_name, relationship, date_of_birth, sex, blood_group)
  on public.persons to authenticated;
grant delete on public.persons to authenticated;

grant select on public.reports to authenticated;
grant insert (person_id, report_date, lab_name, title, notes)
  on public.reports to authenticated;
grant update (report_date, lab_name, title, notes)
  on public.reports to authenticated;
grant delete on public.reports to authenticated;

grant select on public.report_results to authenticated;
grant insert (report_id, test_name, result_value, unit, reference_range, flag, sort_order)
  on public.report_results to authenticated;
grant update (test_name, result_value, unit, reference_range, flag, sort_order)
  on public.report_results to authenticated;
grant delete on public.report_results to authenticated;

grant select on public.medications to authenticated;
grant insert (person_id, name, dosage, frequency, started_on, ended_on, active, notes)
  on public.medications to authenticated;
grant update (name, dosage, frequency, started_on, ended_on, active, notes)
  on public.medications to authenticated;
grant delete on public.medications to authenticated;

grant select on public.conditions to authenticated;
grant insert (person_id, name, diagnosed_on, status, notes)
  on public.conditions to authenticated;
grant update (name, diagnosed_on, status, notes)
  on public.conditions to authenticated;
grant delete on public.conditions to authenticated;

grant select on public.allergies to authenticated;
grant insert (person_id, allergen, reaction, severity, noted_on, notes)
  on public.allergies to authenticated;
grant update (allergen, reaction, severity, noted_on, notes)
  on public.allergies to authenticated;
grant delete on public.allergies to authenticated;

grant select on public.consents to authenticated;
grant insert (person_id, consent_type, consent_version, consent_text, status)
  on public.consents to authenticated;

grant select on public.feedback to authenticated;
grant insert (category, body) on public.feedback to authenticated;

grant select on public.help_requests to authenticated;
grant insert (topic, details, contact_channel) on public.help_requests to authenticated;

grant select on public.deletion_requests to authenticated;
grant select on public.audit_events to authenticated;

-- `family_invitations`, membership mutation, authorization mutation, deletion
-- mutation, audit write, and private deletion ledger receive no client grants.

-- app_backend is the limited owner of SECURITY DEFINER functions/triggers.
grant select, insert, delete on public.profiles to app_backend;
grant select, insert, update, delete on public.families to app_backend;
grant select, insert, update, delete on public.family_memberships to app_backend;
-- UPDATE is required by SELECT ... FOR UPDATE in accept/revoke RPCs; direct
-- update remains guarded and no client role receives it.
grant select, insert, update, delete on public.family_invitations to app_backend;
grant select, insert, update, delete on public.person_authorizations to app_backend;
grant select, update, delete on public.persons to app_backend;
grant select, update on public.reports to app_backend;
grant select, update on public.report_results to app_backend;
grant select, update on public.medications to app_backend;
grant select, update on public.conditions to app_backend;
grant select, update on public.allergies to app_backend;
grant select, update, delete on public.consents to app_backend;
grant select, delete on public.feedback to app_backend;
grant select, delete on public.help_requests to app_backend;
grant select, insert, update on public.deletion_requests to app_backend;
grant insert on public.audit_events to app_backend;
grant select, insert, update on private.deleted_accounts to app_backend;

-- Trusted outreach code is isolated behind service_role and the outreach
-- schema. It is not in PostgREST db-schemas and no browser role has USAGE.
grant select, insert, update, delete on all tables in schema outreach to service_role;

-- Application-owned DB code never reads or mutates the protected auth schema.
-- Verified identity/phone come from PostgREST's signed JWT request settings;
-- Auth deletion uses the supported Auth Admin API in trusted server code.

-- ---------------------------------------------------------------------------
-- Functions: revoke all defaults, then explicitly expose the minimum
-- ---------------------------------------------------------------------------

revoke all on all functions in schema audit from public, anon, authenticated, service_role;
revoke all on all functions in schema private from public, anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated, service_role;

-- Helper predicates are callable only because RLS policy evaluation needs
-- EXECUTE. They derive identity from verified request claims and cannot inspect another user.
grant execute on function public.app_current_user_id() to authenticated;
grant execute on function public.app_is_family_member(uuid) to authenticated;
grant execute on function public.app_has_family_role(uuid, text[]) to authenticated;
grant execute on function public.app_is_person_manager(uuid) to authenticated;
grant execute on function public.app_is_person_viewer(uuid) to authenticated;
grant execute on function public.app_is_report_viewer(uuid) to authenticated;
grant execute on function public.app_is_report_editor(uuid) to authenticated;
grant execute on function public.app_has_active_deletion_request() to authenticated;

-- User-JWT RPCs. Each rechecks authorization inside SECURITY DEFINER code.
grant execute on function public.app_create_family(text) to authenticated;
grant execute on function public.app_invite_member(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.app_accept_invite(uuid) to authenticated;
grant execute on function public.app_revoke_invite(uuid) to authenticated;
grant execute on function public.app_change_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.app_remove_member(uuid, uuid) to authenticated;
grant execute on function public.app_revoke_person_authorization(uuid, uuid) to authenticated;
grant execute on function public.app_delete_family(uuid) to authenticated;
grant execute on function public.app_request_account_deletion() to authenticated;
grant execute on function public.app_cancel_account_deletion() to authenticated;

-- Service-only paths. Never grant these to authenticated or anon.
grant execute on function public.app_prepare_account_deletions(integer) to service_role;
grant execute on function public.app_pending_auth_deletions(integer) to service_role;
grant execute on function public.app_mark_account_auth_deleted(uuid) to service_role;
grant execute on function public.app_purge_expired_invitations() to service_role;

-- Trigger only; this is not an application RPC.
grant execute on function public.app_handle_new_user() to supabase_auth_admin;

-- Future tables/functions must opt into privileges in their own migration.
alter default privileges in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema private
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema outreach
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated, service_role;
alter default privileges in schema private
  revoke execute on functions from public, anon, authenticated, service_role;
alter default privileges in schema audit
  revoke execute on functions from public, anon, authenticated, service_role;

-- Ownership transfers and privilege finalization are complete; remove the
-- migration role's temporary membership in the no-login code-owner role.
revoke app_backend from postgres;

commit;
