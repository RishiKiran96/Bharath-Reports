-- Google identities are keyed by the stable provider subject, never by email.
ALTER TABLE br.users ALTER COLUMN phone_hmac DROP NOT NULL;
ALTER TABLE br.users ADD COLUMN IF NOT EXISTS google_subject_hmac TEXT UNIQUE;
ALTER TABLE br.users ADD COLUMN IF NOT EXISTS email_hmac TEXT UNIQUE;
ALTER TABLE br.users ADD COLUMN IF NOT EXISTS tour_completed_at TIMESTAMPTZ;
ALTER TABLE br.users DROP CONSTRAINT IF EXISTS users_has_identity;
ALTER TABLE br.users ADD CONSTRAINT users_has_identity CHECK (phone_hmac IS NOT NULL OR google_subject_hmac IS NOT NULL OR email_hmac IS NOT NULL);

CREATE TABLE IF NOT EXISTS br.product_feedback (
  id TEXT PRIMARY KEY,
  page TEXT NOT NULL CHECK (page IN ('home','login','profile','all','family','diabetes','hypertension','plan')),
  category TEXT NOT NULL CHECK (category IN ('suggestion','problem','other')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS br.email_challenges (
  id TEXT PRIMARY KEY,
  email_hmac TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS email_challenges_expiry_idx ON br.email_challenges(expires_at);
