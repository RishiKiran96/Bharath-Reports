-- Migration 008: per-feedback agent model + admin settings (Kattappa wiring).
-- agent_model is validated against the OpenCode Go catalogue in the API;
-- NULL means "use the configured default" (br.admin_settings key
-- 'agent_default_model', seeded to muse-ember-1.1). No clinical data here.
-- Journal: version 008, checksum recorded by migrate.ts. Idempotent.

ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS agent_model TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS agent_job_id TEXT NULL;

CREATE TABLE IF NOT EXISTS br.admin_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO br.admin_settings(key, value)
VALUES ('agent_default_model', 'muse-ember-1.1')
ON CONFLICT (key) DO NOTHING;
