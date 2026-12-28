-- Migration 007: Bharath Reports Control Centre.
-- Admin MFA auth, feedback triage, operational telemetry and alert state.
-- No patient clinical values are stored in any table added here.
-- Journal: version 007, checksum recorded by migrate.ts. Idempotent.

-- 1) Feedback triage fields (reuse the existing feedback table).
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS user_id TEXT NULL REFERENCES br.users(id) ON DELETE SET NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new'
  CHECK (status IN ('new', 'reviewing', 'planned', 'in_progress', 'resolved', 'archived'));
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium'
  CHECK (priority IN ('low', 'medium', 'high', 'critical'));
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS admin_notes TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS github_issue_url TEXT NULL;
ALTER TABLE br.product_feedback ADD COLUMN IF NOT EXISTS github_issue_number INT NULL;

CREATE INDEX IF NOT EXISTS product_feedback_created_idx ON br.product_feedback(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS product_feedback_status_idx ON br.product_feedback(status, created_at DESC);
CREATE INDEX IF NOT EXISTS product_feedback_unread_idx ON br.product_feedback(created_at DESC) WHERE read_at IS NULL;

-- 2) Administrator accounts and MFA sessions. TOTP secrets are encrypted by
-- the application with ADMIN_ENCRYPTION_KEY; passwords are scrypt hashes.
CREATE TABLE IF NOT EXISTS br.admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  totp_secret_enc TEXT NOT NULL,
  totp_last_step BIGINT NULL,
  disabled_at TIMESTAMPTZ NULL,
  last_login_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.admin_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  admin_id TEXT NOT NULL REFERENCES br.admin_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  ip_hmac TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_sessions_admin_idx ON br.admin_sessions(admin_id);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON br.admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS br.admin_login_challenges (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES br.admin_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_challenges_expiry_idx ON br.admin_login_challenges(expires_at);

-- 3) Administrator audit trail (actions/IDs only, never feedback content or PHI).
CREATE TABLE IF NOT EXISTS br.admin_audit_log (
  id TEXT PRIMARY KEY,
  admin_id TEXT NULL REFERENCES br.admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NULL,
  target_id TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_hmac TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_created_idx ON br.admin_audit_log(created_at DESC, id DESC);

-- 4) Sanitized security events (never raw IPs, request bodies or medical data).
CREATE TABLE IF NOT EXISTS br.security_events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  route TEXT NULL,
  ip_hmac TEXT NULL,
  user_id TEXT NULL,
  detail TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS security_events_created_idx ON br.security_events(created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_kind_idx ON br.security_events(kind, created_at DESC);

-- 5) Sanitized product events for reliable feature-usage and failure counts.
-- No user identifier, page queries, feedback text or clinical values.
CREATE TABLE IF NOT EXISTS br.app_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  route TEXT NULL,
  reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_events_created_idx ON br.app_events(created_at DESC);
CREATE INDEX IF NOT EXISTS app_events_name_idx ON br.app_events(name, created_at DESC);

-- 6) Monitoring snapshots populated by the separate monitoring worker.
CREATE TABLE IF NOT EXISTS br.ops_uptime_monitors (
  monitor_id INT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  url TEXT NULL,
  host TEXT NULL,
  port INT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  status INT NULL,
  last_check_at TIMESTAMPTZ NULL,
  last_ping_ms INT NULL,
  uptime_24h NUMERIC(6, 5) NULL,
  uptime_7d NUMERIC(6, 5) NULL,
  uptime_30d NUMERIC(6, 5) NULL,
  uptime_90d NUMERIC(6, 5) NULL,
  avg_ping_7d NUMERIC(10, 2) NULL,
  cert_days_remaining INT NULL,
  cert_valid_to TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.ops_uptime_hourly (
  monitor_id INT NOT NULL,
  bucket TIMESTAMPTZ NOT NULL,
  up_count INT NOT NULL DEFAULT 0,
  down_count INT NOT NULL DEFAULT 0,
  avg_ping_ms NUMERIC(10, 2) NULL,
  PRIMARY KEY (monitor_id, bucket)
);
CREATE INDEX IF NOT EXISTS ops_uptime_hourly_bucket_idx ON br.ops_uptime_hourly(bucket DESC);

CREATE TABLE IF NOT EXISTS br.ops_host_snapshot (
  id TEXT PRIMARY KEY,
  cpu_pct NUMERIC(6, 2) NULL,
  mem_pct NUMERIC(6, 2) NULL,
  mem_used_bytes BIGINT NULL,
  mem_total_bytes BIGINT NULL,
  swap_pct NUMERIC(6, 2) NULL,
  disk_pct NUMERIC(6, 2) NULL,
  disk_used_bytes BIGINT NULL,
  disk_total_bytes BIGINT NULL,
  load1 NUMERIC(8, 2) NULL,
  load5 NUMERIC(8, 2) NULL,
  load15 NUMERIC(8, 2) NULL,
  temp_c NUMERIC(6, 2) NULL,
  uptime_sec BIGINT NULL,
  net_rx_bps BIGINT NULL,
  net_tx_bps BIGINT NULL,
  containers_running INT NULL,
  containers_total INT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.ops_host_history (
  bucket TIMESTAMPTZ PRIMARY KEY,
  cpu_pct NUMERIC(6, 2) NULL,
  mem_pct NUMERIC(6, 2) NULL,
  disk_pct NUMERIC(6, 2) NULL,
  swap_pct NUMERIC(6, 2) NULL,
  load1 NUMERIC(8, 2) NULL,
  temp_c NUMERIC(6, 2) NULL
);

CREATE TABLE IF NOT EXISTS br.ops_containers (
  name TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  health TEXT NULL,
  cpu_pct NUMERIC(6, 2) NULL,
  mem_bytes BIGINT NULL,
  image TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.ops_container_events (
  id TEXT PRIMARY KEY,
  container_name TEXT NOT NULL,
  prev_status TEXT NULL,
  new_status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ops_container_events_created_idx ON br.ops_container_events(created_at DESC);

CREATE TABLE IF NOT EXISTS br.ops_backup_runs (
  id TEXT PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  size_bytes BIGINT NULL,
  target TEXT NOT NULL,
  error_code TEXT NULL
);
CREATE INDEX IF NOT EXISTS ops_backup_runs_started_idx ON br.ops_backup_runs(started_at DESC);

CREATE TABLE IF NOT EXISTS br.ops_alert_state (
  key TEXT PRIMARY KEY,
  last_sent_at TIMESTAMPTZ NOT NULL,
  last_payload TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.ops_notifications (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  ok BOOLEAN NOT NULL,
  error_code TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ops_notifications_created_idx ON br.ops_notifications(created_at DESC);

CREATE TABLE IF NOT EXISTS br.ops_ssl_status (
  host TEXT PRIMARY KEY,
  valid_to TIMESTAMPTZ NULL,
  days_remaining INT NULL,
  issuer TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7) Indexes supporting range-filtered overview and usage queries.
CREATE INDEX IF NOT EXISTS users_created_idx ON br.users(created_at);
CREATE INDEX IF NOT EXISTS reports_created_idx ON br.reports(created_at);
CREATE INDEX IF NOT EXISTS sessions_user_created_idx ON br.sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_created_idx ON br.audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_action_idx ON br.audit_events(action, created_at DESC);
