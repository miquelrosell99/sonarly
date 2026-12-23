-- Real star timestamps (ISO-8601 UTC with milliseconds, e.g. 2026-12-23T09:00:00.123Z).
-- NULL means unstarred. user_playlists also gets the column because the native
-- interactions upsertStar writes playlist favorites through the same helper as
-- song/album/artist favorites.
-- Backfill rule: junction tables carry no star-timestamp column (user_songs.last_played
-- is last-play time, never star time), so pre-existing starred = 1 rows are stamped
-- with the migration run time in the same ISO-8601 millis format; starred = 0 rows
-- keep starred_at = NULL. The schema_migrations ledger applies this file once.

ALTER TABLE user_songs ADD COLUMN starred_at TEXT;
ALTER TABLE user_albums ADD COLUMN starred_at TEXT;
ALTER TABLE user_artists ADD COLUMN starred_at TEXT;
ALTER TABLE user_playlists ADD COLUMN starred_at TEXT;

UPDATE user_songs SET starred_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE starred = 1;
UPDATE user_albums SET starred_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE starred = 1;
UPDATE user_artists SET starred_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE starred = 1;
UPDATE user_playlists SET starred_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE starred = 1;
