-- Per-user cross-device play queue (one row per user, last-writer-wins on the
-- Subsonic surface; optional baseUpdatedAt compare-and-set on the native API).
-- song_ids is an ordered JSON array of song id strings: a JSON array preserves
-- exact order AND duplicate entries without positional child-row churn, and
-- liveness/scope filtering happens at read and write time in SQL.
-- position_ms is integer milliseconds (Subsonic `position` unit; native web
-- converts seconds<->ms explicitly). updated_at is UTC ISO-8601 with millis
-- (YYYY-MM-DDTHH:MM:SS.mmmZ), written server-side with a monotonic bump on ties.

CREATE TABLE IF NOT EXISTS user_play_queues (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  song_ids TEXT NOT NULL DEFAULT '[]',
  current_song_id TEXT,
  position_ms INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  changed_by TEXT NOT NULL DEFAULT ''
);
