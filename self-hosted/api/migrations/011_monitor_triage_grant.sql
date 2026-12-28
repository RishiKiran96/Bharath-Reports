-- Migration 011: let the read-only monitor role aggregate triage counts
-- for the Telegram Kattappa view. Counts-only columns: no message text,
-- summaries, hashes, or user linkage. Guarded so test databases without
-- the br_monitor role still migrate cleanly.
-- Journal: version 011, checksum recorded by migrate.ts. Idempotent.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'br_monitor') THEN
    GRANT SELECT (triage_status, triage_category, severity, processed_at,
                  agent_authorized, agent_job_queued_at, github_issue_number)
      ON br.product_feedback TO br_monitor;
  END IF;
END $$;
