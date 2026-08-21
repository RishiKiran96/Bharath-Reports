-- =============================================================================
-- Local seed for the Supabase development stack.
--
-- Supabase Auth identities must be created through the supported Auth API, not
-- by a general seed that inserts directly into the protected auth schema.
-- The pgTAP files under supabase/tests/database create transaction-scoped
-- synthetic fixtures for isolation tests.
--
-- What IS seeded here: the operator-published consent version catalogue for
-- onboarding (ON1). The rows must match lib/domain/consent-texts.ts exactly;
-- a mismatch makes app_onboard_self reject the client texts.
-- =============================================================================

begin;

-- consent_versions is service-role insert-only; local seed runs as the
-- migration role, which owns the table during `supabase db reset`.
insert into public.consent_versions (version, consent_type, language)
values
  ('account-2026.08-draft-1',  'account',                'en'),
  ('account-2026.08-draft-1',  'account',                'te'),
  ('account-2026.08-draft-1',  'account',                'kn'),
  ('storage-2026.08-draft-1',  'health_record_storage',  'en'),
  ('storage-2026.08-draft-1',  'health_record_storage',  'te'),
  ('storage-2026.08-draft-1',  'health_record_storage',  'kn'),
  ('guardian-2026.08-draft-1', 'guardian_declaration',   'en'),
  ('guardian-2026.08-draft-1', 'guardian_declaration',   'te'),
  ('guardian-2026.08-draft-1', 'guardian_declaration',   'kn')
on conflict do nothing;

commit;
