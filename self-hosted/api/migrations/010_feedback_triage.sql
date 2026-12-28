-- Migration 010: automated feedback triage queue (DB-backed).
-- Existing rows are NOT auto-processed on deploy: rows that pre-date this
-- migration go to needs_review (or issue_created when a manual issue already
-- exists); only submissions after 010 enter the automatic pending queue.
-- Sensitive/raw feedback never leaves this table: triage_summary and
-- message_hash are internal-only, affected_count is private.
-- Journal: version 010, checksum recorded by migrate.ts. Idempotent.

ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS triage_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS triage_category TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS triage_confidence DOUBLE PRECISION NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS triage_reason TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS triage_summary TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS severity TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS message_hash TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS duplicate_of_feedback_id UUID NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS duplicate_of_issue_number INT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS affected_count INT NOT NULL DEFAULT 1;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS agent_authorized BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS agent_job_queued_at TIMESTAMPTZ NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS classifier_model TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS classification_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS triage_error TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS product_feedback_triage_idx
  ON br.product_feedback (triage_status, created_at);
CREATE INDEX IF NOT EXISTS product_feedback_message_hash_idx
  ON br.product_feedback (message_hash);

-- Pre-010 rows: manual cohort, never auto-triaged retroactively.
UPDATE br.product_feedback
SET triage_status = CASE WHEN github_issue_url IS NOT NULL THEN 'issue_created' ELSE 'needs_review' END,
    triage_reason = 'pre_triage_cohort'
WHERE triage_status = 'pending';

INSERT INTO br.admin_settings(key, value)
VALUES ('feedback_digest_last_at', '')
ON CONFLICT (key) DO NOTHING;
