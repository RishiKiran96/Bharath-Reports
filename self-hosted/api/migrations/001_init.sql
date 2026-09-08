-- Migration 001: synthetic self-profile vertical slice.
-- App-owned schema "br". All ids are app-generated UUID text.
-- Journal: version 001, checksum recorded by migrate.ts.

CREATE SCHEMA IF NOT EXISTS br;

CREATE TABLE IF NOT EXISTS br.schema_migrations (
  version TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.invitations (
  id TEXT PRIMARY KEY,
  token_hmac TEXT NOT NULL UNIQUE,
  consumed_at TIMESTAMPTZ NULL,
  consumed_by_user_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.users (
  id TEXT PRIMARY KEY,
  phone_hmac TEXT NOT NULL UNIQUE,
  invite_id TEXT NOT NULL REFERENCES br.invitations(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.otp_challenges (
  id TEXT PRIMARY KEY,
  phone_hmac TEXT NOT NULL,
  invite_hmac TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  consumed_at TIMESTAMPTZ NULL,
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS otp_challenges_phone_idx ON br.otp_challenges(phone_hmac);

CREATE TABLE IF NOT EXISTS br.sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES br.users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON br.sessions(user_id);

CREATE TABLE IF NOT EXISTS br.persons (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES br.users(id),
  display_name TEXT NOT NULL,
  date_of_birth TEXT NULL,
  relationship TEXT NOT NULL DEFAULT 'self',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, relationship)
);

CREATE TABLE IF NOT EXISTS br.reports (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES br.persons(id),
  title TEXT NOT NULL,
  report_date TEXT NOT NULL,
  lab_name TEXT NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reports_person_idx ON br.reports(person_id, report_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS br.results (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES br.reports(id) ON DELETE CASCADE,
  test_name TEXT NOT NULL,
  value TEXT NOT NULL,
  unit TEXT NULL,
  reference_range TEXT NULL
);
CREATE INDEX IF NOT EXISTS results_report_idx ON br.results(report_id);

CREATE TABLE IF NOT EXISTS br.consents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES br.users(id),
  version TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, version)
);

-- Append-only audit: no UPDATE/DELETE for runtime role; enforced by grants
-- template (REVOKE) and this trigger as defense-in-depth.
CREATE TABLE IF NOT EXISTS br.audit_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NULL,
  action TEXT NOT NULL,
  ref_type TEXT NULL,
  ref_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION br.prevent_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_no_update ON br.audit_events;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON br.audit_events
  FOR EACH ROW EXECUTE FUNCTION br.prevent_audit_mutation();

-- Durable rate-limit buckets: key (e.g. send:phone:<hmac>:<window>) -> count.
CREATE TABLE IF NOT EXISTS br.rate_buckets (
  key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  count INT NOT NULL DEFAULT 0
);
