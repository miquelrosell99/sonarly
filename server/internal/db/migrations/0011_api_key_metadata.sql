-- API key self-service metadata: display name and last-used timestamp.
-- key_hash was already an unindexed SHA-256 hex digest lookup column; the
-- unique index backs O(1) verification and prevents digest collisions.
-- The schema_migrations ledger runs each file once per database (same
-- convention as 0006/0007/0009 ALTER TABLE additions).

ALTER TABLE api_keys ADD COLUMN name TEXT NOT NULL DEFAULT '';

ALTER TABLE api_keys ADD COLUMN last_used_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_api_keys_key_hash ON api_keys(key_hash);
