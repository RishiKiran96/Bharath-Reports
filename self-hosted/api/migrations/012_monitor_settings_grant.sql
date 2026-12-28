-- Migration 012: monitor role may read/update the three Kattappa model
-- default settings (Telegram model selection writes the SAME global
-- settings the dashboard uses). Column-limited; no other settings keys
-- are granted. Guarded for test databases without br_monitor.
-- Journal: version 012, checksum recorded by migrate.ts. Idempotent.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'br_monitor') THEN
    GRANT SELECT (key, value) ON br.admin_settings TO br_monitor;
    GRANT UPDATE (value, updated_at) ON br.admin_settings TO br_monitor;
  END IF;
END $$;
