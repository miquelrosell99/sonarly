# Sonarly Database Schema

Sonarly uses **SQLite** via `modernc.org/sqlite` (pure Go). The database file is `SONARLY_DB_PATH` — default `./data/sonarly.db` in bare `config.Load` and `/data/db/sonarly.db` in the image/compose (independent of `SONARLY_DATA_DIR`, which defaults to `./data` and holds avatars/artist images/upload staging). Migrations run automatically on startup from the embedded files in `server/internal/db/migrations/`.

This document reflects the schema produced by migrations **0001–0013**:

| Migration | What it does |
|---|---|
| `0001_baseline.sql` | Complete schema distilled from the old migration chain (001–049), with audit fixes (real FKs on `user_libraries`, unique `genres.name`, FK-child indexes) |
| `0002_job_payload.sql` | `scan_jobs.payload` (typed JSON job payloads) + `scan_jobs.created_at` (pending-visible job ordering) |
| `0003_search_fts.sql` | FTS5 virtual tables (`songs_fts`, `albums_fts`, `artists_fts`) + initial backfill |
| `0004_search_fts_backfill_fix.sql` | Idempotent full-corpus FTS re-backfill (re-asserts index↔corpus invariant on every database) |
| `0005_normalize_legacy_numerics.sql` | Truncates fractional REAL numerics written by the retired server (mtimes, durations, bitrates, listening-history completion) to the integer semantics the Go server writes; typeof() guards make it a no-op on fresh databases |
| `0006_share_download.sql` | `playlists.share_download` (link-share download permission, NOT NULL DEFAULT 0 — existing links stay stream-only) |
| `0007_song_codec.sql` | `songs.codec` (TEXT, NULL = not yet probed) + `songs.atmos` (INTEGER NOT NULL DEFAULT 0 — true Dolby Atmos, E-AC-3 JOC) |
| `0008_user_library_owner.sql` | `libraries.owner_user_id` → `users(id)` `ON DELETE SET NULL` + partial UNIQUE index `idx_libraries_owner_user` (one managed library per user) |
| `0009_user_storage_quota.sql` | `users.storage_quota_gb` (REAL NOT NULL DEFAULT 0 — personal library upload quota in decimal GB, 0 = disabled) + `upload_sessions.user_id` → `users(id)` `ON DELETE CASCADE` with index |
| `0010_user_play_queues.sql` | `user_play_queues` (per-user cross-device play queue: ordered JSON `song_ids`, `current_song_id`, millisecond `position_ms`, `updated_at`, `changed_by`) |
| `0011_api_key_metadata.sql` | `api_keys.name` (`TEXT NOT NULL DEFAULT ''`) + `api_keys.last_used_at` (nullable `TEXT`) + unique index `idx_api_keys_key_hash` |
| `0012_starred_at.sql` | `starred_at` (`TEXT`, nullable) on `user_songs`, `user_albums`, `user_artists`, and `user_playlists`; backfills `starred = 1` rows to migration run time `strftime('%Y-%m-%dT%H:%M:%fZ','now')` (ISO-8601 UTC millis) and leaves `starred = 0` rows `NULL` |
| `0013_replaygain_album_gain.sql` | `songs.replay_gain_album` (`REAL`, nullable — album ReplayGain gain in dB, `NULL` = tag absent) |

## Contents

- [Conventions](#conventions)
- [Identity and settings](#identity-and-settings)
- [Catalog](#catalog)
- [Libraries](#libraries)
- [Per-user interaction state](#per-user-interaction-state)
- [Playlists](#playlists)
- [Listening history and bookmarks](#listening-history-and-bookmarks)
- [Play queues](#play-queues)
- [Background jobs and uploads](#background-jobs-and-uploads)
- [Full-text search](#full-text-search-0003--0004)

## Conventions

- Primary keys are UUIDs stored as `TEXT` unless noted.
- Boolean flags are stored as `INTEGER` (`0` = false, `1` = true).
- Timestamps are stored as ISO-8601 `TEXT` (default `datetime('now')`).
- File modification times (`mtime`) are Unix milliseconds stored as `INTEGER`.
- Ratings are `REAL` (half-ratings supported).
- Soft deletion / "missing" detection uses the `active` flag on `songs`, `albums`, `artists`, `genres`, and `labels`.
- Applied migrations are recorded in the `schema_migrations` ledger (`filename`, `applied_at`); migrations are forward-only and never edited after shipping.

## Identity and settings

### `users`

Authenticated accounts.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `TEXT` | Primary key (UUID) |
| `username` | `TEXT` | Unique |
| `password_hash` | `TEXT` | Bcrypt hash for web UI sessions |
| `is_admin` | `INTEGER` | Default `0` |
| `storage_quota_gb` | `REAL` | Default `0` (disabled) — personal library upload quota in decimal GB for non-admin uploads (added in `0009`) |
| `created_at` | `TEXT` | Default `datetime('now')` |
| `subsonic_password_encrypted` | `TEXT` | AES-GCM-sealed password used for Subsonic token derivation (key derived from `SESSION_SECRET`) |
| `name` / `surname` / `email` | `TEXT` | Optional profile fields |
| `avatar_path` | `TEXT` | Filename of the avatar stored under `SONARLY_DATA_DIR/avatars/` |
| `max_bitrate_kbps` / `transcode_format` | `INTEGER`/`TEXT` | Per-user playback preferences (bitrate ceiling 64–320 kbps, format `mp3`/`aac`/`opus`, or NULL for server default). Editable by admins or by the user themselves via `PATCH /api/me/playback`; `max_bitrate_kbps` is a hard ceiling (`min(requested, userCap)`) on stream transcode decisions |
| `hide_explicit` / `blur_explicit_titles` / `blur_explicit_covers` | `INTEGER` | Explicit-content preferences |

### `sessions` / `api_keys`

Session store (`sid`, `sess`, `expire`; index on `expire` for the periodic sweep; `sess` holds the JSON `userId`/`username`/`isAdmin` snapshot, so per-user session invalidation scans and filters in Go, optionally keeping the current `sid`).

API keys (`ON DELETE CASCADE` from `users`):

| Column | Type | Notes |
|--------|------|-------|
| `id` | `TEXT` | Primary key (UUID) |
| `user_id` | `TEXT` | Owning user → `users(id)` `ON DELETE CASCADE` (indexed by `idx_api_keys_user`) |
| `key_hash` | `TEXT` | SHA-256 hex digest of the plaintext token (never the raw key); unique index `idx_api_keys_key_hash` (`0011`) backs O(1) verification |
| `name` | `TEXT NOT NULL DEFAULT ''` | Display name added in `0011_api_key_metadata.sql` (`''` for pre-existing keys); 1–100 trimmed characters on self-service create |
| `created_at` | `TEXT` | Default `datetime('now')`; self-service writes UTC ISO 8601 with milliseconds |
| `last_used_at` | `TEXT` (nullable) | Added in `0011`; UTC ISO 8601 of most recent verified `X-API-Key` authentication through `AuthMiddleware`, written best-effort at most once per 60s per key |

### `settings` / `user_preferences`

Key-value server settings (`key`, `value`, `updated_at`) and per-user preference blobs (`preferences` JSON, PATCH allowlisted keys; one row per user).

## Catalog

### `artists`, `labels`

`id`, `name` (`COLLATE NOCASE`, unique case-insensitively), `active`, image URL/local path, `musicbrainz_artist_ids` (on `artists`) / `musicbrainz_label_ids` (on `labels`), `bio`, `external_urls`. Image columns are prefixed per table (`artist_image_url`/`artist_image_local_path` on `artists`, `label_image_url`/`label_image_local_path` on `labels`). `genres` is narrower: `id`, `name` (unique case-insensitively via `idx_genres_name_unique`), `active`, and `parent_id` (self-reference, `ON DELETE SET NULL`) for the genre tree.

### `cover_arts`

Embedded/cached artwork: `id`, `format`, `data` (BLOB), `hash` (indexed — dedupe), `created_at`.

### `albums`

| Column | Notes |
|--------|-------|
| `id`, `name` (`COLLATE NOCASE`) | |
| `artist_id` → `artists`, `artist_name` | Cached display name |
| `year`, `original_year` | |
| `genre`, `genre_id` → `genres` | Cached name + FK |
| `cover_art_id` → `cover_arts` | `ON DELETE NO ACTION` (unchanged from the old schema) |
| `active` | Missing-file detection |
| `catalog_numbers`, `barcode`, `asin` | Identifiers |
| `musicbrainz_album_id`, `musicbrainz_release_group_id`, `musicbrainz_album_artist_ids` | MusicBrainz linkage |
| `compilation`, `release_type` | |
| `total_tracks`, `total_discs` | `TEXT` (preserves "12/14"-style tags) |

Album-level metadata fields are only filled when empty, so user edits survive rescans.

### `songs`

The central table. Highlights:

- **Files**: `file_path` (UNIQUE), `mtime` (Unix ms), `checksum` (indexed), `library_id` → `libraries` (indexed).
- **Identity**: `title` (`COLLATE NOCASE`), `track_number`, `disc_number`, `artist_id` → `artists`, `album_id` → `albums`, `genre`/`genre_id`, `year`.
- **Technical**: `duration`, `bit_rate`, `bits_per_sample`, `sample_rate`, `channels`, `bpm`, `replay_gain` (REAL, track ReplayGain gain in dB; `NULL` = tag absent), `replay_gain_album` (REAL, added in `0013` — album ReplayGain gain in dB; `NULL` = tag absent; populated from `REPLAYGAIN_ALBUM_GAIN` tags on scan and merge-preserved on rescan when a later tag read is absent; peak tags are not stored), `media_type`, `gapless`, `codec` (TEXT, NULL = probe could not identify the stream), `atmos` (INTEGER — true Dolby Atmos: E-AC-3 with the JOC configuration, `dec3` `num_dep_sub > 0`).
- **Display**: `display_artist`, `display_album_artist`, `sort_name`, `comment`, `mood`, `explicit`, `cover_art_missing`.
- **MusicBrainz**: `music_brainz_id`, `musicbrainz_track_id`, `musicbrainz_work_id`, `musicbrainz_disc_id`.
- **Dates**: `original_release_date`, `release_date`, `original_year`.
- **Relations**: `remix_of`, `original_artist`, `producers`, `isrcs`, `total_tracks`, `total_discs`.
- **Lyrics**: `lyrics`, `synced_lyrics`.
- **Aggregates**: `average_rating` (denormalized across users).

### Junction tables

Multi-value relations, all `(owner_id, value_id, position)` with composite PKs, cascading deletes, and both directions indexed:

`song_artists`, `album_artists`, `song_genres`, `album_genres`, `song_composers`, `album_labels`.

## Libraries

### `libraries`

Admin-managed folders: `id`, `name`, `path` (UNIQUE), `organize_pattern` (default `{albumArtist}/({year}) {album}/{disc:00}{track:00} - {title}`), `is_default`, `owner_user_id` → `users(id)` `ON DELETE SET NULL` (added in `0008`), timestamps. A default library is seeded from `SONARLY_LIBRARY_PATH` on first start. `owner_user_id` is non-null on app-managed per-user libraries (partial UNIQUE index `idx_libraries_owner_user` enforces one per user); `user_libraries` remains the sole content ACL, and `owner_user_id` is set to NULL on account deletion (keeping the folder/library for admin reassignment). Managed user libraries have `is_default = 0` enforced.

### `user_libraries`

Per-user library assignment — **a security boundary**, enforced on every content query and stream/download path. Composite PK `(user_id, library_id)` with real cascading FKs (audit fix; the old schema had none).

## Per-user interaction state

`user_songs`, `user_albums`, `user_artists`, `user_playlists` — star/rating rows per entity (ratings are `REAL`; `user_songs` also carries `play_count`/`last_played`). All four also carry `starred_at` (`TEXT`, nullable, added in `0012`): ISO-8601 UTC timestamp with milliseconds (e.g. `2026-12-23T09:00:00.123Z`) while `starred = 1`, `NULL` when unstarred. Both native favorites (`interactions.upsertStar`) and `/rest` `star`/`unstar` write it with `COALESCE(starred_at, now)` semantics so re-starring an already-starred row preserves its original timestamp; pre-`0012` starred rows were backfilled with the migration run timestamp because the junction tables store no star-time column (`user_songs.last_played` is last-play time, not star time). `user_playlists.starred_at` is maintained for uniform upsert writes; `getStarred` only lists songs/albums/artists. Composite PKs, cascading FKs, child-column indexes.

## Playlists

### `playlists`

`id`, `name`, `owner_id` → `users` (cascade), `visibility` (`private`/`shared`/`public`/`link`), `share_token` (UNIQUE, minted iff visibility=link), `share_download` (link-share download permission: gates ZIP packs and `?download=1` for token viewers), `is_smart`, `rules_json` (smart-playlist rules), `resolve_mode` (`tracks` = owner's data / `query` = live per-viewer), `description`, timestamps.

### `playlist_songs` / `playlist_shares`

Members (`position` ordered) and per-user shares with `can_edit`. Both cascade on delete, both directions indexed.

## Listening history and bookmarks

- `listening_history`: `id`, `user_id`, `song_id`, `played_at`, `duration_listened` (seconds), `completion` (REAL), `client`, `source`; indexed on `(user_id, played_at)` and `song_id`.
- `bookmarks`: PK `(user_id, song_id)`, `position` (milliseconds — same unit as Subsonic bookmark `position`), `comment`, timestamps.

## Play queues

### `user_play_queues` (0010)

One row per user holding the cross-device play queue shared by native
`/api/me/play-queue` and OpenSubsonic `savePlayQueue`/`getPlayQueue`.

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | `TEXT` | PK, FK → `users(id)` `ON DELETE CASCADE` (owner is always taken from auth identity) |
| `song_ids` | `TEXT` | Ordered JSON array of song id strings (`'[]'` default); preserves exact order and duplicate entries; filtered against `songs.active = 1` and `user_libraries` on write and read |
| `current_song_id` | `TEXT` | Nullable current song id; kept with `position_ms` only while still present in the filtered list, else first remaining song at position 0 (or NULL at 0 when empty) |
| `position_ms` | `INTEGER` | Position in integer milliseconds (`NOT NULL DEFAULT 0`), matching Subsonic `position` unit |
| `updated_at` | `TEXT` | Server-generated UTC ISO-8601 with milliseconds (`YYYY-MM-DDTHH:MM:SS.mmmZ`); bumped +1 ms on tie/clock skew so successive writes are strictly ordered |
| `changed_by` | `TEXT` | Username of the last writer (`NOT NULL DEFAULT ''`), rendered as Subsonic `changedBy` |

Migration ledger semantics: migrations are recorded by filename in
`schema_migrations`, so a database that already applied `0011` still applies
`0010_user_play_queues.sql` once (filenames are ordered only for pending runs).

## Background jobs and uploads

- `scan_jobs`: `id`, `type`, `status` (`pending`/`running`/`done`/`error`), `started_at`, `finished_at`, `stats`, `error`, plus from 0002: `payload` (typed JSON) and `created_at` (status orders by `COALESCE(started_at, created_at)` so queued work is visible).
- `ingest_jobs`: `id`, `run_id` (batch), `source_path` (NOT NULL, deliberately not UNIQUE), `status`, `target_path`, `error`, duplicate flags, timestamps.
- `upload_sessions`: `id`, `library_id` → `libraries` (cascade), `created_at`, `duplicate_strategy`, `user_id` → `users` (cascade, NULL on legacy rows; session creator for owner-scoped non-admin access, added in `0009`). Chunks are staged on disk, not in the DB.

## Full-text search (0003 + 0004)

Three **regular** (self-contained) FTS5 virtual tables, keyed by the content row's rowid:

- `songs_fts(title)` — tokenized `unicode61`
- `albums_fts(name, artist_name)`
- `artists_fts(name)`

Regular tables were chosen deliberately: on this FTS5 build, external-content tables misbehave (DELETE of an absent rowid reports `SQLITE_CORRUPT`; INSERT OR REPLACE duplicates). The cost is a second copy of the indexed text — trivial at music-library scale.

The indexes are maintained by explicit statements **inside the transactions that write the content rows** (`library.PersistSong` syncs the rows it touches; the scanner's deactivation pass removes songs leaving the catalog). Migration 0004 re-backfills all three tables so the invariant "indexes mirror the active corpus" holds on every database.
