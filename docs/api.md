# Sonarly API Reference

Sonarly exposes two HTTP APIs from a single Go process:

1. **Native management REST API** at `/api/*` — used by the React web UI.
2. **OpenSubsonic API** at `/rest/*` — compatible with Subsonic/OpenSubsonic clients.

The server also serves the built React SPA at `/*` in production.

## Native REST API (`/api`)

**Source of truth: [`server/api/openapi.yaml`](../server/api/openapi.yaml)** (OpenAPI 3.1, 105 paths, 102 under `/api`). Every native endpoint, its request/response schemas, and its error shapes are documented there. The Go router is coverage-tested against the spec in both directions (a chi.Walk test fails the build if a route is missing from the spec or vice versa), so the spec cannot drift from the implementation silently.

Preview or validate the spec with [Redocly](https://redocly.com/):

```bash
npx @redocly/cli lint server/api/openapi.yaml        # lint (config: server/api/redocly.yaml)
npx @redocly/cli build-docs server/api/openapi.yaml  # render standalone reference docs
npx @redocly/cli preview-docs server/api/openapi.yaml  # local preview server
```

### Surface overview

| Area | Endpoints (selection) |
|---|---|
| Health | `GET /health`, `GET /healthz`, `GET /ready` |
| Auth & profile | `POST /api/login`, `POST /api/logout`, `POST /api/setup`, `GET/PATCH /api/me`, `GET/PATCH /api/me/preferences`, `POST /api/me/avatar`, `GET /api/avatars/{id}` |
| Catalog | `/api/songs`, `/api/albums`, `/api/artists`, `/api/genres` (+ tree), `/api/years`, `/api/search` (full-text), `/api/cover-art/{id}`, `/api/home`, `/api/suggestions` |
| Playback | `GET /api/stream/{id}` (+ `?download=1` single-track download), `POST /api/download` (multi-track ZIP pack), `POST /api/songs/{id}/scrobble`, `/api/playback/auto-dj`, `/api/players`, `GET /api/bookmarks` + `PUT`/`DELETE /api/songs/{id}/bookmark` (ms `position`), `GET`/`PUT /api/me/play-queue` (cross-device play queue), `POST /api/me/now-playing` (now-playing tracker update at gapless handoff) |
| Playlists | `GET/POST /api/playlists` (static + smart), `GET/PUT/DELETE /api/playlists/{id}`, `POST /api/playlists/{id}/songs` (append — skips duplicates, existing order kept, new ids appended at the end), `GET /api/playlists/{id}/albums` (cover mosaic), share members (`POST /api/playlists/{id}/share`, `DELETE /api/playlists/{id}/share/{userId}`), share links (`POST /api/playlists/{id}/share-link` mint/regenerate with `allowDownload`, `PATCH /api/playlists/{id}/share-link` toggles download permission without rotating the token, `DELETE /api/playlists/{id}/share-link` clears), share-token guest access |
| User data | `/api/favorites`, `/api/ratings` (0–5, half steps — target must be an active in-scope song/album/artist or a playlist viewable by the caller under the playlist access policy, else 404 with no write), listening statistics |
| Library ops | `POST /api/scans`, `GET /api/scans/status`, `/api/ingest` (+ trigger), `/api/conflicts`, `/api/upload/sessions` (admin, or owner of the target personal library — creator-bound sessions, MP3/FLAC/OGG/M4A only, per-user `storage_quota_gb`), `GET /api/libraries` (picker list: non-personal libraries — all for admins, assigned for non-admins — plus own personal library; never another user's personal library) |
| Admin | users CRUD, user↔library assignment, libraries CRUD, genres, media settings, system tasks (+ history, run), status, missing-files management, ingest runs |
| Metadata | song/album tag editing, cover-art upload, MusicBrainz/LRCLIB proxies, artist images, artist refetch |
| Realtime | `GET /api/events` (SSE job-event feed, session cookie only) |

Membership writes come in two shapes: `PUT /api/playlists/{id}` with `songIds` **replaces** the whole membership (smart playlists reject it), while `POST /api/playlists/{id}/songs` **appends** to it. Both require edit access (owner or `canEdit` share) and validate that every id is an active song inside the caller's library scope — one bad id fails the whole write with 400.

`PATCH /api/me` updates only the caller's own `name`, `surname`, and `email` (omitted fields unchanged; strings trimmed, empty strings or `null` clear the column to NULL; unknown keys such as `isAdmin` or `password` ignored) and returns `{"user": ...}` in the `GET /api/me` shape.

Stream query parameters on `GET /api/stream/{id}` (and `/rest/stream.view`):

- `maxBitRate` — requested transcode bitrate in kbps (64–10000; clamped against the user's bitrate cap; out-of-range ignored).
- `download=1` — direct download with Content-Disposition; never transcodes.
- `c` — client identity key used for now-playing tracking (first User-Agent token when absent). The web player passes a stable-per-tab UUID from `sessionStorage` on every player stream so separate browser tabs have distinct now-playing clients; scrobble labels are unaffected.
- `preload` — exact value `"1"` or `"true"` marks a speculative direct-byte fetch: skips now-playing stream recording (`RecordStream`) and never transcodes (serves direct original bytes with normal Range support, occupying no ffmpeg slot). Web Audio engine byte fetches (both the current track loaded via `fetch` + `decodeAudioData` and next-track prefetch) use `preload=1` and report audible starts via `POST /api/me/now-playing`; progressive `<audio>` fallback stream URLs never pass `preload`.
- `transcodeFallback` — `"0"` opts into fail-closed transcode startup: when ffmpeg fails at spawn/pipe startup, answers HTTP 503 with `Retry-After` and zero original-file bytes instead of falling back to direct streaming. Absent or `"1"` keeps the default direct fallback (`transcodeFallback=0` also applies on `/rest/stream.view`; legacy `/rest` callers that omit it are unchanged). `ErrSlotsFull` saturation answers 503 + `Retry-After` in both modes. Mid-stream failures after bytes flow keep their existing behavior. Web player stream URLs set `transcodeFallback=0`.
- `format` — explicit target format `mp3`, `aac`, `opus` (exact lowercase) overriding user `transcodeFormat` for this request, or `raw`. Unsupported values are ignored (treated as unset, like invalid `maxBitRate`). `raw` forces direct original bytes: never transcodes even with `maxBitRate`, `timeOffset`, or `replayGain` set. Without `raw`, explicit format acts as `targetFormat` in the transcode decision (raw file suffix comparison — same rules/quirks as user `transcodeFormat`); a positive `timeOffset` or non-unity `replayGain` factor forces a transcode even when suffix matches.
- `timeOffset` — seek offset in **seconds** (integer or fractional float, finite, `0 <= v <= 2592000` = 30 days; negative/NaN/Inf/invalid values ignored as `0`). Positive values force a transcode (except `format=raw`, `download`, `preload`) and insert `-ss <rounded ms, trailing zeros trimmed>` before `-i` in ffmpeg argv (no shell). Uncapped `opus` transcodes use `-b:a 128k` (libopus rejects `-q:a`).
- `replayGain` / `replayGainPreamp` — `replayGain=track` or `album` enables server-side ReplayGain on **transcoded streams only** (anything else = `off`, default, so legacy clients are unchanged). Preamp is `replayGainPreamp` in dB (`-15..15`, invalid/out-of-range → `0`). Gain rule: track mode = track gain fallback album gain fallback `0` dB; album mode = album gain fallback track gain fallback `0` dB; total dB clamped to `-30..+15`; linear factor `10^(dB/20)`; ffmpeg gets `-af volume=<factor>` (6 decimals) only when factor != 1. Non-off mode on a transcode response sets `X-ReplayGain-Applied: <factor>` (also on HEAD transcode decisions; removed on 503 or direct fallback). Direct streams never apply the filter and omit the header. The web player does not use these URL params — it applies Web Audio `GainNode` gain for all streams to avoid double gain.

### Authentication (`/api/*`)

- Login via `POST /api/login` sets a signed session cookie (`HttpOnly`, `SameSite=Strict`, 7-day lifetime).
- Ordinary `/api/*` routes require a valid session cookie or API key (anonymous callers without credentials get 401). Routes reachable without authentication are: `POST /api/login`, `POST /api/logout`, `GET /api/setup`, `POST /api/setup` (while zero users exist), `POST /api/signup` (answers 404 unless `SONARLY_SIGNUP_ENABLED=true`), `GET /api/avatars/{id}`, and anonymous `POST /api/client-errors`. Health probes `GET /health`, `GET /healthz`, `GET /ready` are also unauthenticated (outside `/api`).
- Share-token grant routes additionally allow anonymous callers, checked by the playlist policy (missing or out-of-scope grants answer 404, not 403): `GET /api/playlists/{id}?shareToken=...`, `GET /api/playlists/{id}/albums?shareToken=...`, `GET`/`HEAD /api/stream/{id}?share=...` (also `?download=1` single-track download once `shareDownload` is enabled), `POST /api/download?shareToken=...` (ZIP pack, requires `shareDownload`), and `GET /api/cover-art/{id}?share=...`.
- **Cover art thumbnails, ETags, and cache:** both native `GET /api/cover-art/{id}` and OpenSubsonic `/rest/getCoverArt.view` accept optional `size` (integer pixels, clamped to **32..1024**). A valid `size` serves a fit-downscaled JPEG at quality 85 without upscaling (`Content-Type: image/jpeg`); omitted, non-numeric, non-integer, or `<= 0` `size` serves the exact original image bytes and `Content-Type`. Every non-redirect image 200 carries `Cache-Control: private, max-age=86400` and a strong `ETag` (quoted SHA-256 hex of the exact served bytes); `If-None-Match` (comma list, `W/` prefix, or `*`) matching after authorization answers `304 Not Modified` with the same `ETag` and `Cache-Control` and an empty body. `/rest` artist external-image tiers still pass `302` redirects through unchanged (not resized or cached). Resized JPEGs are cached on disk under `<DataDir>/cache/covers/` (bounded to 256 MiB / 4096 entries, content-hash keyed); `user_libraries` scope on native `/rest` and playlist share-token grants are always verified BEFORE any cache lookup, so out-of-scope callers get native 404 (or 401 without an anonymous token) and `/rest` enveloped code 70 — never cached bytes or a 304.
- User API keys are an alternative credential on ordinary routes (`X-API-Key` header). `/api/events` accepts the session cookie only (EventSource cannot set headers).
- Admin routes additionally require `is_admin`; content routes are scoped by library assignment (`user_libraries`).

### Error contract

Native API errors are JSON `{"error": "..."}` with an appropriate status code. The OpenSubsonic adapter is different by design — see below.

### Account self-service

| Method & path | Authentication | Contract |
|---|---|---|
| `GET /api/me/api-keys` | Session cookie or `X-API-Key` | `{ "apiKeys": [ { id, name, createdAt, lastUsedAt } ] }` — caller's own keys newest first; `lastUsedAt` is ISO 8601 or `null`. Never returns `key_hash` or plaintext tokens. |
| `POST /api/me/api-keys` | Session cookie **only** (`X-API-Key` → 403) | Body `{ "name": string }` (trimmed, non-empty, max 100 chars). Returns `201` `{ id, name, createdAt, apiKey }` — `apiKey` (`snk_` + 64 hex chars, 256 random bits) is shown **once**; only its SHA-256 hex digest is stored. |
| `DELETE /api/me/api-keys/{id}` | Session cookie **only** (`X-API-Key` → 403) | Returns `200` `{"ok": true}`. Runs `WHERE id = ? AND user_id = ?`; unknown ids and another user's key ids both return `404` (ownership never leaked). Revoked keys fail immediately. |
| `POST /api/me/password` | Session cookie **only** (`X-API-Key` → 403) | Body `{ "currentPassword": string, "newPassword": string }`. Returns `200` `{"ok": true}`; wrong current password or `newPassword` shorter than 8 chars returns `400` without changing anything. |
| `PATCH /api/me/playback` | Session cookie or `X-API-Key` | Body `{ "transcodeFormat"?: "mp3"\|"aac"\|"opus"\|null, "maxBitrateKbps"?: integer\|null }` (64–320 kbps). Omitted fields stay unchanged; explicit `null` clears to server default. Returns `200` `{ user }` (`PublicUser`, same shape as `GET /api/me`, which also includes `transcodeFormat` and `maxBitrateKbps`). |

Security and session rules:

- **A leaked API key cannot mint keys or rotate the password.** Creating/revoking API keys and changing the password require an interactive session cookie; an `X-API-Key` caller receives `403` with `{"error": "Session authentication required"}` (anonymous callers receive `401`). `GET /api/me/api-keys` also works with a session cookie and is fully scoped to the caller's user id.
- **API key usage tracking:** on a successful `X-API-Key` authentication through the session middleware, `api_keys.last_used_at` is updated best-effort in UTC ISO 8601, throttled in memory to at most one write per 60s per key hash so hot streaming requests do not issue a SQLite write per request.
- **Password rotation and Subsonic auth:** `currentPassword` is verified with `bcrypt.CompareHashAndPassword` before any transaction begins. On success both `password_hash` (bcrypt cost 12) and `subsonic_password_encrypted` (AES-256-GCM sealed with the `SESSION_SECRET`-derived key) are updated from `newPassword` in one transaction together with deleting all **other** sessions of that user. The caller's current session stays valid; existing API keys are **not** revoked (revoke them explicitly via `DELETE /api/me/api-keys/{id}`). OpenSubsonic token auth (`t = md5(subsonicPassword + salt)`) uses the new password immediately because `subsonic_password_encrypted` seals the same account password; plaintext `p=` auth remains unimplemented, and `apiKey` clients are unaffected. `password` and API-key create bodies ignore extra JSON fields (never mass-assigned).
- **ReplayGain preferences:** `/api/me/preferences` accepts allowlisted `replayGainMode` (`off`|`track`|`album`, default `off`) and `replayGainPreampDb` (finite number `-15` to `15` inclusive, default `0`; out-of-range or non-number values rejected with 400 rather than clamped). Unknown keys still return 400.
- **Transcode preferences:** `transcodeFormat` and `maxBitrateKbps` live on the `users` table columns read by stream transcoding. `maxBitrateKbps` is a hard ceiling regardless of who set it: the stream decision computes `min(requested, userCap)`, so a client requesting a lower bitrate gets the lower bitrate and a request above the cap is capped.

### Cross-device play queue

Both native play-queue endpoints require authentication (`RequireAuth`); the owner is always taken from the authenticated identity (`userId` in a PUT body is ignored). Positions are **integer milliseconds** everywhere (`positionMs` here, `position` on bookmarks and Subsonic `position`). Full schema details live in `server/api/openapi.yaml` (`PlayQueue`, `PlayQueueState`).

| Method & path | Contract |
|---|---|
| `GET /api/me/play-queue` | Returns `200` `{ "queue": { "songIds": string[], "currentSongId": string\|null, "positionMs": number, "updatedAt": string\|null }, "songs": Song[] }`. Never-saved queue returns `200` with `songIds: []`, `currentSongId: null`, `positionMs: 0`, `updatedAt: null`, `songs: []`. |
| `PUT /api/me/play-queue` | Body `{ "songIds": string[], "currentSongId"?: string\|null, "positionMs"?: number, "baseUpdatedAt"?: string\|null }` (`songIds` required, max 10000; negative `positionMs` or unparseable `baseUpdatedAt` → 400). Returns `200` with the same `{ queue, songs }` shape and fresh server `updatedAt`. |

- `position` on `PUT /api/songs/{id}/bookmark` and bookmark entries from `GET /api/bookmarks` is also in **milliseconds** (identical unit and `bookmarks` rows as Subsonic `createBookmark`/`getBookmarks`). Writing bookmarks or the play queue never records plays, scrobbles, or listening-history rows.
- **Scope & read adjustment:** ids are filtered on write and again on read against `songs.active = 1` and `user_libraries` (admins global over active songs; `library_id IS NULL` admin-only), preserving order and duplicates. `songs` holds full native `Song` DTOs aligned 1:1 with `queue.songIds` (`songs[i].id === queue.songIds[i]`). Stored `positionMs` and `currentSongId` are kept only when the stored current song is still in the filtered list; otherwise current falls back to the first remaining song at position 0 (or `null` at 0 when empty). Write-side `currentSongId` missing from filtered ids also falls back to first remaining at position 0; omitted `currentSongId` defaults to first remaining.
- **Timestamps & concurrency:** `updatedAt` is server-generated UTC ISO-8601 with milliseconds (`YYYY-MM-DDTHH:MM:SS.mmmZ`), bumped +1 ms on ties so successive writes order strictly. `baseUpdatedAt` omitted or `null` is last-writer-wins. Non-null `baseUpdatedAt` with a strictly newer stored row answers **409** with `{ "error": string, "queue": {...}, "songs": [...] }` (the current server queue) and writes nothing.


### Now-playing handoff report

`POST /api/me/now-playing` updates the caller's in-memory now-playing tracker entry without streaming bytes. The web player calls it once per audible Web Audio engine track start (initial track load and each sample-exact handoff) because engine `AudioBuffer` bytes were fetched with `preload=1` (whose GET deliberately skipped stream-start `RecordStream`). Normal non-preload `<audio>` stream GETs — including `<audio>` fallback tracks — already record now-playing via `RecordStream` at stream start and do not call it, and anonymous/share-token playback never calls it.

- **Auth:** `RequireAuth` — session cookie or `X-API-Key` (anonymous callers get 401).
- **Query:** optional `c` string sets the tracker's device/client key (otherwise the first User-Agent token is used, matching `players.Tracker`). The web player passes its per-tab `sessionStorage` `c` value.
- **Body:** JSON `{ "songId": string }` with a non-empty `songId`.
- **Scope:** `songId` must be an `active = 1` song inside the caller's `user_libraries` scope (admins global over active songs; `library_id IS NULL` admin-only), identical to the stream rule. Missing, inactive, out-of-scope, or non-admin `library_id IS NULL` songs all answer 404 `{"error": "..."}` and leave the tracker unchanged.
- **Responses:** `200` `{"ok": true}` (or when no recorder is configured, a no-op `200`); `400` malformed JSON or missing/empty `songId`; `401` unauthenticated; `404` not found / out of scope. Every non-2xx body is native `{"error": "..."}` JSON.
- **Side effects:** calls `RecordStream` on the shared tracker **only** — so the entry immediately appears in both `GET /api/players` and `/rest/getNowPlaying.view` keyed by caller user id + `c` — and **never** writes `user_songs.play_count` or `listening_history`, never runs a scrobble transaction, and never spawns ffmpeg.

## OpenSubsonic API (`/rest`)

Subsonic clients talk to `/rest/*`. Key properties:

- **Auth precedence**: `apiKey` query parameter → `X-API-Key` header → `u`/`t`/`s` token+salt → session cookie. Plaintext `p=` password auth is deliberately not implemented; token auth is what mainstream clients use when you enter a username and password. Invalid API keys short-circuit with code 40; an invalid token falls through to the cookie.
- **Envelope**: responses (including errors) are wrapped in a `subsonic-response` envelope. **Errors are returned with HTTP 200** (`status: "failed"` + `error{code,message}`) — many Subsonic clients abort sync on HTTP 4xx/5xx bodies. Standard error codes: 10 missing auth/param, 40 bad credentials, 70 data not found / out of scope.
- **Format negotiation** via the `f` parameter (`json` default, `xml` supported).
- **Coverage**: browsing/retrieval (`ping`, `getMusicFolders`, `getIndexes`, `getMusicDirectory`, `getAlbumList`/`2`, `getAlbum`, `getArtist`, `getSong`, `search2`, `search3`, `getGenres`, `getCoverArt`, `stream`, `download`, `getLyrics`, `getLyricsBySongId`, `getAvatar`, `getAlbumInfo`/`2`, …), starring/rating (`star`, `unstar`, `setRating`, `scrobble`), bookmarks (`getBookmarks`, `createBookmark`, `deleteBookmark` — scoped bookmark entries, omitted `entry` when a bookmarked song left scope), activity (`getNowPlaying`), playlists (`getPlaylists`, `getPlaylist`, `createPlaylist`, `updatePlaylist`, `deletePlaylist`), and play queues (`savePlayQueue`, `getPlayQueue` — per-user last-writer-wins queue with repeatable `id` list, `current` song id and millisecond `position` >= 0 (invalid negative/non-integer answers code 10; missing `position` is 0), scope-filtered `entry` full-Child songs preserving order and duplicates, `changed`/`changedBy`). Podcast/internet-radio endpoints return valid empty collections. `getOpenSubsonicExtensions` advertises only `transcodeOffset` version 1 — JSON `"openSubsonicExtensions": [{"name": "transcodeOffset", "versions": [1]}]`, XML `<openSubsonicExtensions name="transcodeOffset"><versions>1</versions></openSubsonicExtensions>` — and is publicly accessible without login per the OpenSubsonic spec (no other endpoints bypass `/rest` auth besides existing share-token grants; `formPost`, `songAnnotate`, and `songLyrics` are not advertised, though `getLyricsBySongId.view` works directly). Song `replayGain` objects carry `trackGain` plus optional `albumGain` (present when track gain is present and `songs.replay_gain_album` is non-null).
- **Fidelity notes**: starred entities carry real ISO-8601 millisecond `starred` timestamps (`user_*.starred_at`, newest-starred-first order in `getStarred`/`getStarred2`); song `albumArtists` lists `album_artists` junction artists (falling back to song `artists`); `getAvatar.view?username=` serves avatar image bytes (plain 404 on missing/blank username, unknown user, or missing avatar); `getMusicDirectory.view?id=` accepts active in-scope album ids (full `Song` children), artist ids (album children), or scoped library folder ids from `getMusicFolders`; `search2.view` returns `searchResult2` with `search3`-shaped lists (`query` required — absent param answers code 10, present-empty follows `search3` browse semantics); `getLyricsBySongId.view?id=` returns OpenSubsonic `lyricsList.structuredLyrics` (synced `line start` ms or unsynced plain lines; code 70 on inactive/out-of-scope ids). `getUser.view` keeps `uploadRole = isAdmin` because `/rest/upload.view` is not implemented (native personal-library uploads go through `/api/uploads` and do not imply Subsonic upload support).
- **Scope & stream rules**: `star`/`unstar`/`setRating` require active targets inside the caller's library scope (`library_id IS NULL` is admin-only; admins global over active entities) — missing, inactive, or out-of-scope ids all answer enveloped code 70 on HTTP 200 with nothing written (multi-id `star`/`unstar` is all-or-nothing; invalid `setRating` values still answer 10). Non-admin `getGenres` returns only genres with at least one in-scope active album or song, with scoped counts; admins get the global list. `getGenres` genre `value` + counts wire shape and XML text mapping are unchanged. `/rest` `stream`/`download` honor `preload=1`/`true` and `transcodeFallback=0` with the semantics above (and accept `c` as the now-playing client key).

The full behavioral contract — auth edge cases, format negotiation, XML mapping, and 62 per-endpoint quirks pinned from production observation — is recorded in [`server/internal/modules/opensubsonic/QUIRKS.md`](../server/internal/modules/opensubsonic/QUIRKS.md) (living engineering contract shared with adapter implementers).

## Contract code generation (web client)

The web client generates its TypeScript types from the spec:

```bash
pnpm --filter @sonarly/web contract:gen   # server/api/openapi.yaml → web/src/contract/schema.ts
```

`web/src/contract/schema.ts` is **types-only** for now: runtime code calls the API through `web/src/lib/api.ts` (the canonical HTTP client), and no client module imports the generated schema yet — it is kept as the source for the planned type consolidation. Regenerate after changing the spec; CI fails if the committed schema drifts from the spec.
