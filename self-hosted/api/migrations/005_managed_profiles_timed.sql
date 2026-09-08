-- Migration 005: owner-managed family profiles + timed logs.
-- Contract v1.2 delta (founder wave B9). Parts:
--   1) persons: allow MULTIPLE non-self profiles per owner (e.g. two 'son'
--      profiles) by replacing the old UNIQUE(owner_user_id, relationship) with
--      a partial unique index that still allows only ONE 'self' per owner.
--   2) persons.phone: contact-only, nullable. Never creates an account and
--      never triggers OTP; it is purely display/contact metadata.
--   3) reports.measurement_time: nullable HH:mm for timed glucose/BP logs.
-- br_migrate owns; runtime role stays DML-only (see grants-template.sql).
-- Journal: version 005, checksum recorded by migrate.ts. Every statement is
-- idempotent so a re-run is a no-op.

-- 1) Drop the old unique (owner_user_id, relationship). In Postgres an inline
--    UNIQUE table constraint on (owner_user_id, relationship) is named
--    persons_owner_user_id_relationship_key. Removing it lets an owner create
--    multiple managed profiles sharing the same relationship.
ALTER TABLE br.persons DROP CONSTRAINT IF EXISTS persons_owner_user_id_relationship_key;

-- New rule: at most one SELF profile per owner; non-self profiles are not
-- unique per owner. Partial unique index (rows with relationship<>'self' are
-- excluded, so they are free to repeat).
CREATE UNIQUE INDEX IF NOT EXISTS persons_self_per_owner_idx
  ON br.persons(owner_user_id) WHERE relationship = 'self';

-- 2) Contact phone on a managed profile. Nullable; informational only.
ALTER TABLE br.persons ADD COLUMN IF NOT EXISTS phone TEXT NULL;

-- 3) Timed logs: optional HH:mm measurement time on a report.
ALTER TABLE br.reports ADD COLUMN IF NOT EXISTS measurement_time TEXT NULL;
