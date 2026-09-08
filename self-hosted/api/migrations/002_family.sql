-- Migration 002: family linking + member share code + OTP challenge intent.
-- Contract v1.1 delta. br_migrate owns; runtime role stays DML-only
-- (see grants-template.sql). Journal: version 002, checksum recorded by
-- migrate.ts. Every statement is idempotent so a re-run is a no-op.

-- 1) Permanent member share code on users: 8-char Crockford base32 (no I,L,O,U),
--    unique, nullable-backfilled-once. A unique index (instead of a constraint)
--    is used so this migration is idempotent; Postgres treats NULLs as distinct.
ALTER TABLE br.users ADD COLUMN IF NOT EXISTS member_code CHAR(8);
CREATE UNIQUE INDEX IF NOT EXISTS users_member_code_uniq ON br.users(member_code);

-- Family-link verify find-or-creates the target account without any invite, so
-- users.invite_id must be nullable (only login-created users carry one).
ALTER TABLE br.users ALTER COLUMN invite_id DROP NOT NULL;

-- Crockford base32 alphabet: 10 digits + 22 letters (excludes I, L, O, U).
CREATE OR REPLACE FUNCTION br.gen_member_code() RETURNS text AS $$
DECLARE
  alphabet CONSTANT text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  code text := '';
  i int;
BEGIN
  FOR i IN 1..8 LOOP
    code := code || substr(alphabet, floor(random() * 32)::int + 1, 1);
  END LOOP;
  RETURN code;
END;
$$ LANGUAGE plpgsql;

-- Idempotent backfill: give every existing row a unique code, retrying on the
-- (rare) unique collision. Runs under the migrate role, once, journaled; safe
-- to re-run (only touches rows whose code is still NULL/empty).
DO $$
DECLARE
  r record;
  c text;
BEGIN
  FOR r IN SELECT id FROM br.users WHERE member_code IS NULL OR member_code = '' LOOP
    LOOP
      c := br.gen_member_code();
      BEGIN
        UPDATE br.users SET member_code = c WHERE id = r.id;
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        NULL; -- collision; loop retries with a fresh code
      END;
    END LOOP;
  END LOOP;
END;
$$;

-- 2) OTP challenge intent binding: distinguish otp-login challenges from
--    family-link challenges so each verify path rejects the other's challenges.
--    owner_user_id binds a family-link challenge to the requesting owner.
ALTER TABLE br.otp_challenges ADD COLUMN IF NOT EXISTS intent TEXT NOT NULL DEFAULT 'login'
  CHECK (intent IN ('login', 'family-link'));
ALTER TABLE br.otp_challenges ADD COLUMN IF NOT EXISTS owner_user_id TEXT NULL REFERENCES br.users(id);

-- 3) Family links: owner links member. PK(owner,member), owner<>member.
--    display_name is the owner-supplied label for the linked member (the member
--    account may have no profile yet); it is what GET /family returns.
CREATE TABLE IF NOT EXISTS br.family_links (
  owner_user_id TEXT NOT NULL REFERENCES br.users(id),
  member_user_id TEXT NOT NULL REFERENCES br.users(id),
  display_name TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_user_id, member_user_id),
  CHECK (owner_user_id <> member_user_id)
);
CREATE INDEX IF NOT EXISTS family_links_owner_idx ON br.family_links(owner_user_id);
CREATE INDEX IF NOT EXISTS family_links_member_idx ON br.family_links(member_user_id);