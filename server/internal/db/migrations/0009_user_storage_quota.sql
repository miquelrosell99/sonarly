-- Per-user upload quota in decimal GB for personal library uploads (0 = disabled).
-- Upload session creator identity lets non-admin library owners run chunked
-- uploads without gaining access to other users' or admins' sessions.
ALTER TABLE users ADD COLUMN storage_quota_gb REAL NOT NULL DEFAULT 0;

ALTER TABLE upload_sessions ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_upload_sessions_user_id ON upload_sessions(user_id);
