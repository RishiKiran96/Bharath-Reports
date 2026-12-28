-- Migration 009: unified agent model references + per-role defaults.
-- Canonical form is qualified: 'opencode-go/<id>' or 'codex/<id>'.
-- Bare legacy values (OpenCode Go ids stored before 009) are normalized to
-- opencode-go/<id>. Roles: implementation (existing key), review,
-- orchestration. Defaults validated against catalogues in the API.
-- Journal: version 009, checksum recorded by migrate.ts. Idempotent.

UPDATE br.product_feedback
SET agent_model = 'opencode-go/' || agent_model
WHERE agent_model IS NOT NULL AND position('/' in agent_model) = 0;

UPDATE br.admin_settings
SET value = 'opencode-go/' || value
WHERE key = 'agent_default_model' AND position('/' in value) = 0;

INSERT INTO br.admin_settings(key, value)
VALUES ('agent_review_model', 'codex/gpt-6.2-sol')
ON CONFLICT (key) DO NOTHING;

INSERT INTO br.admin_settings(key, value)
VALUES ('agent_orchestration_model', 'codex/gpt-6.2-sol')
ON CONFLICT (key) DO NOTHING;
