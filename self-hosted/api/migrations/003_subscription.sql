-- Migration 003: durable per-user subscription entitlements and the durable
-- OCR usage quota per UTC calendar month.
-- Journal: version 003, checksum recorded by migrate.ts (owned by br_migrate).
-- Runtime role stays DML-only (see grants-template.sql). Idempotent; a re-run
-- is a no-op.

-- Durable server-owned entitlements. There is NO public endpoint that grants
-- paid status: plan/status are written only by the operator/migrate role.
-- When a paid period lapses, entitlement resolution downgrades limits to free
-- WITHOUT deleting, hiding or altering any person/report/export records.
CREATE TABLE IF NOT EXISTS br.subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES br.users(id),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','plus')),
  status TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('free','active','canceling','expired')),
  monthly_price_inr INT NULL,
  period_end TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Durable OCR usage per UTC calendar month (key: 'YYYY-MM'). Reservations are
-- a single atomic INSERT..ON CONFLICT conditional update (see app.ts), so
-- concurrent extraction requests cannot overshoot the monthly cap.
CREATE TABLE IF NOT EXISTS br.ocr_monthly_usage (
  user_id TEXT NOT NULL REFERENCES br.users(id),
  month TEXT NOT NULL,
  count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, month)
);
