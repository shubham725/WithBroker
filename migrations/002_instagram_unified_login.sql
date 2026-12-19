-- Additive schema for Instagram Unified Login OAuth state & AES-256-GCM encrypted token storage.
-- Note: Required only if persisting Instagram tokens in PostgreSQL instead of Firebase Firestore Admin SDK.

CREATE TABLE IF NOT EXISTS crm_instagram_oauth_states (
  state_hash TEXT PRIMARY KEY,
  nonce_hash TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  admin_uid TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  consumed_at BIGINT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_instagram_oauth_states_expires
  ON crm_instagram_oauth_states (expires_at);

CREATE TABLE IF NOT EXISTS crm_instagram_connections (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
