# Troubleshooting

Problem → cause → fix, ordered by how often each comes up in self-hosted setups.

## Container unhealthy or keeps restarting

- **Cause:** invalid configuration — the server exits at boot when `SESSION_SECRET` is missing/shorter than 32 characters or `SONARLY_LIBRARY_PATH` is unset.
- **Fix:** `docker logs sonarly` shows the exact complaint (`invalid configuration: SESSION_SECRET must be set and at least 32 characters`). Generate a secret with `openssl rand -hex 32`, set `MUSIC_LIBRARY_PATH`, and recreate the container (`docker compose up -d`).
- **Cause:** `user libraries: ...` on startup when `SONARLY_USER_LIBRARIES_PATH` is enabled — the user libraries root is missing/unwritable (mount not configured, host folder owned by someone else) or overlaps another library root.
- **Fix:** make sure the compose `volumes:` entry for `/media/users` (or your chosen container path) exists and its host folder (`USER_LIBRARIES_PATH`) is writable by `PUID`, and that no other library is registered at or above that path (or nesting non-child folders inside it). Sonarly intentionally never creates a missing root on the container filesystem.
- **Cause:** the healthcheck fails while migrations run on first boot of a large database.
- **Fix:** the check has a 15 s start period and retries; give first boot a minute. `curl -fsS http://localhost:4533/healthz` should return `{"status":"ok"}` once up (`/ready` also pings SQLite and returns `{"status":"ready"}`).
- **Cause:** `docker compose up -d` fails to create/start the container because name `sonarly` or host port `4533` is already in use (e.g. a second checkout or an existing container on the same host).
- **Fix:** set a different `SONARLY_PORT` in `.env` for a second stack and change or remove `container_name: sonarly` in your local `compose.yaml` — or manage the existing `sonarly` container instead of starting a duplicate against another data folder.

## Library stays empty after adding files

- **Cause:** the files landed outside every registered library root (the rows in the `libraries` table, including auto-created user library folders; the ingest drop folder itself is *not* a library).
- **Fix:** put files in the library folder (or a per-library subfolder of the ingest folder, or use the upload dialog), then wait for the watcher (default poll every 5 s) or trigger a scan: Admin → System tasks → run the scan task, or `curl -X POST -H "Cookie: <session>" http://localhost:4533/api/scans`.
- **Cause:** the library is a network share (NFS/SMB) where modification times and directory listings are unreliable, so the watcher misses changes.
- **Fix:** raise `SONARLY_WATCH_POLL_INTERVAL` (e.g. 30–60 s) and rely on the periodic full scan (`SONARLY_SCAN_INTERVAL_MINUTES`); polling is used precisely because it works where inotify does not.
- **Cause:** the wrong host path is mounted.
- **Fix:** compare `MUSIC_LIBRARY_PATH` on the host with the container's view: `docker exec sonarly ls /media/music | head`.

## Subsonic client can't connect

- **Cause:** the wrong URL. Clients must point at `/rest` (e.g. `http://host:4533/rest`), not the server root.
- **Cause:** legacy plaintext-password auth. Sonarly only accepts token+salt (`u`/`t`/`s`) or API keys — the same mechanism mainstream clients use when you enter username + password in their "Subsonic" auth mode. There is no `p=` password mode.
- **Fix:** in the client, select token auth (often labeled just "Subsonic"), use your Sonarly username/password, and disable any "legacy password" option.
- **Cause:** `SESSION_SECRET` was rotated. The secret seals each user's stored Subsonic password; changing it makes every stored password undecryptable, so token derivation fails even with the right username/password.
- **Fix:** re-enter the password in the client (which re-registers the sealed password), or better: avoid rotating the secret; treat it like a root key (see [configuration.md](configuration.md)).
- **Cause:** the user has no library assigned. Streams and catalog are scoped to assigned libraries; with none assigned the client sees an empty server.
- **Fix:** Admin → Users → assign at least one library.

## SQLite: "database is locked", and how to back up

- **Cause:** another process opened the database file while the server runs (copying it live, or a second container pointing at the same `sonarly.db`).
- **Fix:** only one Sonarly instance per database file. For backups, don't copy the raw files while the server writes — use the SQLite online backup so WAL state is included:
  - `docker exec sonarly wget -qO- http://localhost:3000/healthz >/dev/null` first, then
  - `sqlite3 /path/to/data/sonarly.db ".backup '/path/to/backups/sonarly-$(date +%F).db'"` (the `.backup` command checkpoints the WAL and copies a consistent snapshot).
  - Alternatively stop the container and copy the whole data folder.
- **Fix (temp pressure):** the server runs a single writer with `busy_timeout`; "locked" errors under normal operation indicate the backup/second-accessor case above, not tuning.

## Artwork is missing

- **Cause:** the files have no embedded cover art, and no `cover.jpg`/`folder.jpg` in the album folder. Sonarly reads embedded art and cached covers; it does not guess artwork from filenames beyond the standard companion-image scan.
- **Fix:** embed art in the tags (the tag editor can set album cover art, which propagates to its songs), or add a companion image to the album folder and rescan.
- **Cause:** artist images are missing for obscure artists.
- **Fix:** artist images come from an external metadata provider during the artist-image sync (Admin → System tasks); if the artist is not found there, no image is shown. The sync is rate-limited by design.

## Files park in `review/` and never import

- **Cause:** the file failed ingest validation: unknown/unsupported extension, unparseable tags, or missing required tags (title, artist, album).
- **Fix:** the ingest-runs dashboard (Admin) lists each rejected file and why. Fix the tags (a tag editor on your desktop, or fix in place and re-drop), move the file back into the ingest folder, and the next sweep imports it. Files in `review/` are auto-deleted after the retention period (default 30 days, see [configuration.md](configuration.md)) — don't treat it as long-term storage.

## Duplicate uploads behave unexpectedly

- **Cause:** the duplicate strategy does something different than expected. On a checksum/tag match (same title + album + artist), the strategy decides what survives:
  - `skip` — keep the existing file, drop the upload.
  - `replace_file_and_metadata` — the uploaded file overwrites the existing one.
  - `keep_file_replace_metadata` — keep the existing file, overwrite its tags with the upload's (default).
  - `replace_file_aggregate_metadata` / `keep_file_aggregate_metadata` — same, but merge multi-value metadata instead of replacing.
- **Fix:** pick the strategy per upload in the upload dialog (it defaults to the server setting). If a file was already replaced and you preferred the old one, restore from your backups — replacements are real file operations.

## Performance with large libraries

- **Symptoms:** slow first scan, slow first search, heavy initial page load.
- **Fixes:**
  - First scan of a large library is one-time; rescans use fast paths (mtime + checksum). Schedule it (`SONARLY_SCAN_INTERVAL_MINUTES`) for quiet hours.
  - Keep the database on local disk, not a network share — SQLite on NFS/SMB is the single biggest slowdown.
  - Long lists and grids are virtualized; if the UI feels heavy on an old device, the per-route lazy loading already limits what downloads — check browser dev tools for slow cover-art responses before blaming the app.
  - Transcodes are capped at `SONARLY_TRANSCODE_CONCURRENCY` (default 2) to protect the CPU; clients that request a bitrate cap get ffmpeg, others stream the original file directly (see [transcoding FAQ](#how-does-transcoding-work)).

## Frequently asked questions

### Which Subsonic clients work with Sonarly?

Any client that speaks the OpenSubsonic/Subsonic REST API. Tested in this project: Feishin (desktop), Symphonium (Android), and Music Assistant. DSub and Ultrasonic are expected to work; open an issue if a client doesn't. Point the client at `http://<host>:4533/rest` and use token auth (username + password — the client generates the token). Known gaps: the OpenSubsonic podcast/internet-radio endpoints return empty collections, and legacy `getMusicDirectory`/`search2` are not implemented (`getBookmarks` is implemented). See [api.md](api.md#opensubsonic-api-rest).

### Does Sonarly modify my music files?

No — not on its own. Scans are strictly read-only: the scanner never writes tags, never embeds artwork, never renames. The only writes to files are explicit actions you take: tag edits from the metadata editor (via the Mutagen-backed writer) and moves/renames from the ingest organize step or the organize tool. See [philosophy.md](philosophy.md).

### How do multiple users and libraries work?

An admin creates users and assigns each one one or more libraries — or enables automatic per-user personal libraries via `SONARLY_USER_LIBRARIES_PATH`, which gives each user account (including admins) a personal `<root>/<user-uuid>` library named `<username>'s Library` (auto-created and auto-healed, shown with a lock icon in the selector). The assignment is enforced for non-admins across browsing, search, streaming, downloads, and Subsonic clients; the library dropdown selector additionally never lists another user's personal library, even for admins (admins manage all libraries under **Admin → Libraries** and still have global content access). Favorites, ratings, play counts, history, and playlists are per-user. See [Users and library assignment](features/libraries-and-access.md#users-and-library-assignment) and [Per-user private libraries](features/libraries-and-access.md#per-user-private-libraries).

### Can I migrate from Navidrome (or another Subsonic server)?

There is no automatic importer. Your files are the library, so migration is: point Sonarly's `MUSIC_LIBRARY_PATH` (or legacy `LIBRARY_MUSIC`) at the same music folder and scan — the catalog rebuilds itself. Listening history, ratings, and playlists don't transfer; the per-user data lives in Sonarly's own database. Subsonic clients can be repointed at Sonarly's `/rest` endpoint and re-sync their local caches.

### Why SQLite?

One process, one file, zero external services. SQLite with WAL mode handles a personal music server comfortably — scanning, FTS search, and concurrent streaming included — and it makes backup and restore as simple as copying a file while the built-in `.backup` command keeps snapshots consistent. It is also what lets the whole product run as a single container. See [philosophy.md](philosophy.md#boring-tech-operated-simply).

### Which audio formats are supported?

Scanning, ingest, and playback cover **MP3, FLAC, OGG, and M4A** (AAC/ALAC in an MP4 container). Metadata reading is pure Go (ID3v1/v2, Vorbis comments, MP4 atoms), including multi-value tags, ratings, and synced lyrics (LRC in tags). Other containers (WAV, WMA, …) are not scanned.

### How does transcoding work?

- If a client (or the per-user setting `max_bitrate_kbps` / `transcode_format`) asks for a lower bitrate or a different format than the stored file, Sonarly transcodes on the fly with ffmpeg (target codecs: MP3, AAC, or Opus). Otherwise the original file is streamed directly — no re-encode, no cache.
- Transcoding is capped server-wide at `SONARLY_TRANSCODE_CONCURRENCY` simultaneous ffmpeg processes (default 2). When the cap is reached, additional transcode requests get a 503 with a retry hint; direct streams are never blocked by it.
- Per-user caps set in the user profile (or requested by the client) win over the raw file: effective bitrate = min(requested, user cap).

### Can I run it without Docker?

Yes — follow [Run without Docker (from source)](getting-started.md#run-without-docker-from-source) for the single-binary steps and required dependencies.

### How do I back up?

Stop the container (or use the SQLite `.backup` command for a live consistent snapshot) and copy the data folder (`./config/sonarly/data` in the default compose layout) plus your music. The catalog itself never needs backup — a scan rebuilds it from the files. See [SQLite locks and backup](#sqlite-database-is-locked-and-how-to-back-up) and [deployment backup and rollback](developers/deployment.md#backup-and-rollback).

### Does playback gap across tracks work?

Yes in the web player for browser-decodable tracks: the Web Audio engine prefetches and decodes the next track early from `preload=1` direct original bytes (which never change now-playing, write play counts/history, or spawn ffmpeg) into a bounded ~256 MiB PCM cache, and pre-schedules a fresh `AudioBufferSourceNode` with `source.start(endCtxTime, 0)` on the `AudioContext.currentTime` render clock before the current buffer ends. The audio thread switches PCM buffers on the exact decoded sample boundary independently of JavaScript timer latency; a generation-guarded JS timer only syncs the queue UI/store, scrobble guard, and a `POST /api/me/now-playing` beacon (which also runs once at initial engine track start, since `preload=1` skipped stream-start recording). `repeat: one` pre-schedules a fresh voice from the same cached buffer at the exact boundary. Sample-exactness is exact to decoded PCM length (container/encoder priming or end padding not trimmed by the decoder can still sit at file edges); if next bytes fail to fetch/decode in time on a slow network there is a brief network-wait gap with immediate start on arrival. Tracks whose original format `decodeAudioData` cannot decode (exotic codecs such as WMA) or environments without Web Audio use a progressive `<audio>` element on the normal non-preload stream URL (server transcode as needed and `RecordStream` now-playing on stream start) with normal progressive stream-load transitions; a next-track decode failure is marked per target and never dead-stops playback at the boundary. Gapless behavior in external Subsonic apps (e.g. Symphonium) is up to those clients.

### What happens to files I delete from the library folder?

On the next scan they are marked inactive: they leave browsing, search, and client sync, but their database rows (and your history) are retained rather than destroyed. Re-adding the file reactivates it. This is why scanning is safe to run at any time.

### Is there podcast or internet-radio support?

No. The OpenSubsonic endpoints for podcasts and internet radio stations exist and return valid empty collections so clients that sync them don't error — there is no podcast download or radio management in Sonarly.
