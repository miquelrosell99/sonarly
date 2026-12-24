# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
All notable changes to this project are documented in this file. Add new entries under `## [Unreleased]` using `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, or `Security` subsections; move them into a versioned section when cutting a release. Monthly sections below are condensed historical summaries folded from the retired fragment archive; full original detail for those entries lives in git history.

## [Unreleased]

## [3.1.47] - 2026-12-24

### Changed

- Standardized the web interface on React Aria and one shared component kit, improving keyboard, touch, and loading behavior across library, playback, editing, and administration flows.

## [3.1.46] - 2026-12-23

### Fixed

- **fix(web): make detail Play a real catalog pill and make search work end-to-end (including phones).** `PlayButton`'s default variant and the sponsor link now compose the catalog `Button` instead of the deleted `.btn` class, so detail-page `Play` is an accent pill with hover/press/focus/loading states. `/search` renders its own search field (auto-focused when empty), URL `?q=` sync with the top bar, `Enter` to full results with no highlighted suggestion, result-type tabs with counts, and 50-per-category result lists (up from 5).
  - Verification: new `PlayButton.test.tsx` catalog-pill regression and `SearchBox.test.tsx` Enter-to-results regression; full `pnpm -r build` and `pnpm test` (123 files passed, 1 skipped; 969 tests passed, 11 skipped, token-drift included).
- **fix(web): repair touch artwork, context actions, and detail/table layout.** Touch cards show play/favorite over clean art with a hover-only scrim (no permanent 50% black cover), the playing badge sits bottom-left instead of overlapping the Play circle, inline Play overlay stays off touch row numbers, and drag handles, queue actions, and `LibrarySelector` meet the 48px touch floor. `/tracks` rows gain `...` and right-click song menus; the duplicate `Row Index` column is removed. Album detail drops constant Album/Artist columns, durations right-align in mono, table headers and the column-config gear hide on empty lists, and row indices render unpadded. Artist page sections separate by 32px so album cards no longer collide with `Tracks`. Links now give a copper hover signal instead of silent or dimming hovers.
  - Verification: `Tracks.test.tsx` right-click song-menu regression and `LibraryView.test.tsx` index-label updates; full web suite green.
- **fix(web): real empty/loading states and consistent control registers.** Empty playlists disable Play and offer a `Browse tracks` CTA; Lyrics `Dynamic` mode shows plain lyrics with a sync hint instead of a blank panel; `LibraryView` shows layout skeletons after 300 ms and TanStack Query uses one bounded retry so errors surface promptly. Checkboxes use 4px `rounded-popover` squares instead of circles; `Playlist type` uses `primary-container` with concentric radii, and Create validates inline instead of a muddy disabled accent. Toast animations are WAAPI-safe (jsdom), and a `silent` `NotificationProvider` variant supports tests.
  - Verification: `LibraryView.test.tsx` skeleton regression, `SearchResults.test.tsx` (type tabs + 50-limit URLs), full `pnpm -r build`, `pnpm test` (969 passed), `go build/vet/test ./... -count=1`, and `pnpm docs:check` green. Live seeded-backend captures at 1440/768/390 recorded in the internal audit report.

## [3.1.45] - 2026-12-23

### Changed

- **feat(player): schedule gapless transitions sample-exactly on the Web Audio clock.** Replaced the `ended`-event dual-`<audio>`-deck handoff as the primary web playback path with a `WebAudioEngine` (`web/src/features/player/webAudioEngine.ts`, code-split into its own lazy chunk via dynamic import in `AudioController`) using one `AudioContext` and a shared `replayGainGain → userVolumeGain → destination` GainNode chain. The engine fetches current and next track bytes early with `preload=1` (`fetch` with `credentials: 'same-origin'`, so `?share=` and per-tab `c` work and server byte fetches never call `RecordStream`, write play counts/history, or spawn ffmpeg) and decodes via `decodeAudioData`. Once next `AudioBuffer` is decoded and playing, a fresh `AudioBufferSourceNode` is pre-scheduled with `nextSource.start(endCtxTime, 0)` (`endCtxTime = currentVoice.startCtxTime + (currentBuffer.duration - offsetSeconds)`, minimum safe lead 0.15 s) on the audio render thread clock; a generation-guarded JS timer (`endCtxTime - ctx.currentTime` + 8 ms slack, reschedules if clock behind) only advances store queue/currentSong/currentTime via canonical `next()`/`onEnded()` (explicit index fallback on target mismatch), scrobbles once per rule, and posts `POST /api/me/now-playing?c=<tabId>` once per audible engine start for signed-in non-share sessions. Position derives from the clock rule (greatest `startCtxTime <= ctx.currentTime` voice; store ticks ~200 ms). `repeat: one` pre-schedules a fresh voice from the same cached buffer at the exact boundary offset 0 and re-arms scrobble per loop without bumping `playSession`; shuffle and `repeat: all` pre-schedule `getNextSong` and land the store on that exact song. Decoded PCM LRU cache bounded at ~256 MiB (`length * channels * 4`) pins current and scheduled/next-target buffers and evicts oldest unpinned; per-prefetch `AbortController` + generation tokens abort/drop stale targets without retry storms (`prefetchFailedSongId`) or duplicate in-flight fetches, and seek/pause-resume/same-song replay create fresh sources from RAM with zero byte re-fetch. Single progressive `<audio>` fallback handles missing `AudioContext` or fetch/decode failures via non-preload `streamUrl` (server transcode + `RecordStream` once on stream GET, no beacon on fallback tracks, bounded error-skip/stall timers preserved), chaining progressive `ended` transitions until a manual track change re-arms Web Audio. Continuity bridge adds an optional position adapter to `usePlaybackContinuity` (all 14 legacy `<audio>` tests unchanged) so restored positions apply via `engine.seek` before the first voice starts (no 0 s blip), bookmarks flush from engine positions, and a monotonic user-seek version guard prevents late restore responses from overwriting user seeks. ReplayGain docs/tests updated; bundle total limit raised 970 → 990 KiB (`entry` 380 and `lazyChunk` 350 unchanged).
  - Verification: Vitest `webAudioEngine.test.ts` (12 fake-clock cases: exact `when` equality, late JS timer position/store once, pause cancels current+next `stop`, seek reschedule, RAM-only restart/seek without refetch, repeat-one loops, queue-end idle once + no phantom late start, stale prefetch abort/ignore, decode-fail no retry storm + boundary callback, <0.15 s slow-decode direct start, independent gain nodes/single context, LRU budget/pinning), `AudioController.test.tsx` (22: fallback `<audio>` + injected engine seam), `AudioController.gapless.test.tsx` (9: real engine + real Zustand store on fake clock covering `preload=1` URLs/beacons, shuffle/repeat-all multi-hop + wrap match, repeat-one scrobble re-arm, WMA decode-fail boundary fallback + progressive chain, manual skip abort/stale resolution, queue end + idle restart, stale `<audio>` event isolation), `AudioController.replaygain.test.tsx` (4), `AudioController.continuityEngine.test.tsx` (5: paused restore offset 45 first voice at 45, bookmark restore first voice at 32 with zero 0 s voice, user seek wins over delayed bookmark, tick-driven throttled + pause keepalive bookmark writes, guest/share no sync), `usePlaybackContinuity.test.tsx` (14 unchanged, pass unchanged). Standard gates green: `pnpm -r build` (entry 377.7/380 KiB, lazy `webAudioEngine` chunk 16.6 KiB, total JS 984.1 KiB within new 990 KiB ceiling), `pnpm test` (123 files passed, 1 skipped; 965 tests passed, 11 skipped), `pnpm test:gates`, `pnpm --filter @sonarly/web token-drift`, `pnpm docs:check` (no Go/server or OpenAPI changes; `schema.ts` untouched). Live Playwright headless Chromium (`--autoplay-policy=no-user-gesture-required`, throwaway Go server `:3911` + Vite `:5911`, three exact `288000`-sample 6.000000 s 48 kHz stereo FLAC sine fixtures at 440/880/660 Hz): `AudioContext` `running` at 48 kHz; every natural/loop transition `source.start` called with future `when` strictly greater than `callCurrentTime` — lead times `when - callCurrentTime` were 5.813–6.000 s across runs (`6.000, 5.984` Run A; `6.000, 5.984, 6.000, 5.995` shuffle Run B; `5.813, 5.9997` repeat-one Run C) and consecutive scheduled `when` intervals exactly `6.0 s`; AudioWorklet PCM capture over ~400 ms windows centered on each boundary measured max consecutive near-silent frames (`|sample| < 1e-4`) of **1 frame (0.0208 ms)** at every handoff/loop boundary (vs ≥480 frames for a 10 ms gap) with outgoing/incoming zero-crossing frequencies matching expected sines; now-playing (`/api/players` and `/rest/getNowPlaying.view`) showed only track 1 during track 2 prefetch and zero play_count/history rows before 50%, never showed track 2 before the boundary in a tight poll and first showed track 2 **10 ms** after the boundary, and after handoff showed track 2 on store Media Session and both now-playing surfaces with track 1 `play_count = 1` and track 2 `play_count = 0`; seek paused to 2.5 s exact (`2.5`), seek playing to 3.0 s read `3.0` immediately and `3.299` after 300 ms, pause drift `0` over 400 ms, volume `0.35` set `userVolumeGain.gain.value` to `0.35`, repeat-off queue end went `idle` with zero non-preload stream resource requests on Web Audio tracks; shuffle (`[0,2,1]` repeat-all 3 hops incl. wrap) pre-scheduled id == landed id == expected on every hop, repeat-one logged 2 scrobble POSTs across 2 loops with loop 3 pre-scheduled and `playSession` unchanged; real `wmav2` WMA bytes served for track 2 `preload=1` caused genuine `decodeAudioData` rejection (1 fetch attempt, no retry storm), current track unaffected before boundary, then `<audio>` fallback non-preload stream played (`currentTime` 1.43 s advancing, unpaused) with `RecordStream` now-playing on track 2 on `/api/players` and `getNowPlaying.view` (and initial-track WMA failure fell back immediately on `<audio>`, 0.51 s advancing); **0 page errors and 0 console errors** across all runs.

## [3.1.44] - 2026-12-23

### Added

- **feat(opensubsonic): make `getOpenSubsonicExtensions` publicly accessible per OpenSubsonic spec.** `/rest/getOpenSubsonicExtensions.view` now bypasses credential checks in `auth.Hook` (alongside the A8 share-token bypass, before `apiKey`/token validation so stale credentials never turn capability discovery into an auth error) and returns HTTP 200 `status:"ok"` with `[{"name":"transcodeOffset","versions":[1]}]` for anonymous and authenticated callers in JSON and XML. All other `/rest` endpoints keep their auth hook behavior (`ping`/`getUser` anonymous still answer code 10). Updated `QUIRKS.md` S3 and client/API docs.
  - Verification: `TestGetOpenSubsonicExtensionsPublicAnonymousAndStaleKey` (anonymous JSON/XML, invalid `apiKey` param, authenticated parity, protected endpoints still code 10) and full `go test ./... -count=1` + `go vet ./...` (Go 1.23.12); `pnpm docs:check` passes.

## [3.1.43] - 2026-12-23

### Added

- **feat(player): true gapless playback with dual audio decks.** Replaced the cache-only hidden preloader with two persistent `<audio>` decks in `AudioController`. The standby deck pre-buffers the exact shuffle/repeat-aware next track in the last 30 s (immediately for shorter tracks) via `preload=1` direct original bytes — never touching `RecordStream`/now-playing, `user_songs.play_count`, `listening_history`, or ffmpeg slots. On active-deck `ended`, handoff verifies standby `songId`/URL match and zero error state, repoints `audioRef.current` at the pre-buffered element and calls `.play()` synchronously with **no `src` assignment and no `.load()` on either element**, and advances the store queue/index/`currentTime` at handoff. `lastHandoffRef` plus per-deck `WeakMap` records make the song-change effect skip `src`/`load()` on the handoffed element, and defer standby reconfiguration for 0.5 s so the outgoing element is untouched in the transition window. Added authenticated native `POST /api/me/now-playing?c=<tabId>` (`{songId}` → `200 {"ok":true}`, `400`/`401`/`404` JSON errors, `user_libraries` + active scope with `library_id IS NULL` admin-only): it reuses `loadPlayableSong` and calls `RecordStream` on the shared tracker only, so both `GET /api/players` and `/rest/getNowPlaying.view` update without scrobble/play-count/history writes or ffmpeg spawns. Web calls it once per gapless handoff (signed-in non-share sessions only; `preload=1` URLs never call it). Manual skips/queue jumps load the normal non-preload stream on the active deck; stale targets, standby errors (including browser-undecodable original codecs), or unprepared standby fall back cleanly to the normal non-preload stream URL on active playback; `repeat: one` rewinds without `src`/`load()` and re-arms scrobble. Both decks share one `AudioContext` with per-element `MediaElementSource → GainNode → destination` graphs (`createMediaElementSource` ≤ 1 per element via `WeakMap`), and gain factor and user volume/mute stay synced on both decks. OpenAPI + regenerated `schema.ts` + route inventory + contract field gate updated.
  - Verification: Go 1.23.12 `TestNowPlayingReportGaplessHandoffContract` and `TestNowPlayingReportValidationScopeAndAuth` (in `opensubsonic/nowplaying_report_test.go` covering native `/api/players` + `/rest/getNowPlaying.view` parity, two-tab `c` and cross-user isolation, 400/401/404 JSON scope/liveness/NULL-library matrix, and unchanged `play_count`/`listening_history` before scrobble), existing `playback` preload/transcode suites, `TestSpec*`/`TestRouteInventory`/`TestClientResponseFields`, and full `go test ./... -count=1` + `go vet ./...`; Vitest `AudioController.gapless.test.tsx` (8 dual-deck cases), updated `AudioController.replaygain.test.tsx` (both deck gains/volumes, shared context, StrictMode ≤1 source per element), unchanged `AudioController.test.tsx` (17) and `usePlaybackContinuity.test.tsx` (14); `pnpm -r build` budget green (entry 372.9/380 KiB, total 962.7/970 KiB — limits unchanged), `pnpm test` (121 files passed, 1 skipped; 939 tests passed, 11 skipped, token-drift included), `pnpm test:gates`, `pnpm docs:check`, `token-drift`, idempotent `contract:gen`. Live Playwright Chromium (`:3711` Go server + `:5711` Vite, 3 ffmpeg 8 s FLAC sine fixtures, `--autoplay-policy=no-user-gesture-required`, 2 natural `ended` handoffs): `ended` → incoming `playing` **9.7 ms** and **11.9 ms**, **0 `src` writes and 0 `.load()` calls on both outgoing and incoming elements during both transition windows**, `src` strings unchanged on both decks; standby track 2 at `readyState >= 3` before handoff left native and `/rest` now-playing on track 1 and SQLite `play_count`/`listening_history` at 0; now-playing showed track 2 on both surfaces right after handoff (observed within ~21–23 ms of `ended` including poll overhead) and track 3 after handoff 2; seek on new active deck (`2.505 s`) and Media Session metadata worked; after 2 natural transitions track 1 and track 2 each had `play_count = 1`, track 3 `0`, `listening_history` = 2 rows, and zero page/console errors.

## [3.1.42] - 2026-12-23

### Added

- **feat(library): give admin accounts their own personal libraries too.** With `SONARLY_USER_LIBRARIES_PATH` set, `EnsureUserInTx` and `Reconcile` now provision every user account (admins included) at `<root>/<user-id>` named `"<username>'s Library"` with `is_default = 0` locked, `owner_user_id` set, and the `user_libraries` owner grant; pre-existing admins without one are backfilled on startup reconcile (and healed every 10 minutes) without duplicating existing rows or touching mount-loss/overlap guards. `users.Service.Setup` now invokes `SetUserLibraryHook` inside the first-admin insert transaction (`isAdmin: true`, bcrypt outside tx, zero-user gate in tx), rolls back cleanly on hook error, and runs `afterCommit` scan enqueue after commit; `CreateUser` (admin create and public signup) already ran it. Promoting or demoting an account keeps the same personal library row and folder.
  - Verification: Go 1.23.12 `TestEnsureUserInTxProvisionsAdminIdempotently`, `TestReconcileBackfillsMissingAdminPersonalLibraryOnly`, `TestUserLibraryProvisionHookAndAutoHeal`, `TestUserLibraryNeverCreatesMissingRoot`, `TestSetupUserLibraryHookRunsInsideTxAndCallbackAfterCommit`, `TestSetupRollsBackUserWhenUserLibraryHookFails`, `TestCreateAdminSignupAndPromotePersonalLibraries`, and `TestUserLibrariesEndToEnd` in full `go test ./... -count=1` + `go vet ./...`. Live throwaway server on `:3811` (`SONARLY_USER_LIBRARIES_PATH` pre-created): first-run `POST /api/setup` admin immediately owned `<root>/<user-id>` named `admin1's Library`; an extra admin inserted directly in SQLite without a personal library was backfilled (row, folder, owner grant) by startup `Reconcile` after restart.

### Fixed

- **fix(library): keep other users' personal libraries out of the library dropdown and fix picker canUpload.** `GET /api/libraries` (`pickerList`) never returns another user's personal library to anyone — including admins or libraries manually granted via `user_libraries` — and always includes the caller's own personal library (even if the grant row is missing). Admins get all non-personal libraries plus their own personal library with `canUpload: true` on all returned entries; non-admins keep assignment order (own personal library appended if ungranted) with `canUpload` matching upload permission (`true` on own personal library, `false` on shared non-personal libraries). `canUpload` previously marked every library uploadable for admins while showing other users' personal libraries in the dropdown; stale `selectedLibraryId` values missing from the picker reset to `null` ("All libraries"). Admin management (`/api/admin/libraries`) and content scope (`GetScope`) are unchanged.
  - Verification: Go `TestPickerListNeverExposesOtherUsersPersonalLibraries` (S/S2/PA/PB matrix, manual `AssignToUser` of foreign personal libraries, missing own grant, no `path`/`organizePattern` leak, full `/api/admin/libraries` list + 401/403 matrix); Vitest `useLibraryLists.test.tsx` (stale foreign personal-library selection reset, valid kept), `AdminLibraries.test.tsx` (table renders all `/admin/libraries` rows including another user's personal library while `useLibraries` selector probe shows only picker items); full `pnpm test` (932 passed, 11 skipped), `pnpm -r build` (bundle budget green), `pnpm test:gates`, `pnpm docs:check`, `token-drift` green. Live HTTP + Playwright Chromium on `:3811` + Vite `:5811` verified admin picker options `All libraries`, `Shared Music`, `admin1's Library` (never other users' libraries, even with a stale localStorage selection of another user's personal library resetting to `All libraries`), `alice` picker `All libraries` + `alice's Library`, and full admin `/api/admin/libraries` management list.

## [3.1.41] - 2026-12-23

### Added

- **feat(playback): add ReplayGain track/album loudness normalization and album-gain persistence.** Migration `0013_replaygain_album_gain.sql` adds nullable `songs.replay_gain_album` (scan populates from `REPLAYGAIN_ALBUM_GAIN` tags, merge-preserving rescans keep stored values when tags are absent; native `Song` JSON gains `replayGainAlbum` and `/rest` `replayGain` adds optional `albumGain` alongside `trackGain`). `replayGainMode` (`off` default/`track`/`album`) and `replayGainPreampDb` (`-15..15`, strict validation) join the `/api/me/preferences` allowlist and a new ReplayGain card on Settings → Playback. The web player applies `ReplayGainLinear` (`10^(dB/20)` with total dB clamped `-30..+15`, track↔album fallback, preamp applied on missing/zero gains, `off` = 1) through one Web Audio `GainNode` downstream of `<audio>` for BOTH direct and transcoded streams while `audio.volume` stays user volume — web stream URLs omit `replayGain` so ffmpeg never volume-filters web audio (zero double gain). External `/rest` and native stream callers can opt into server-side ffmpeg `volume` filtering on transcodes via `replayGain=track|album` + `replayGainPreamp` (`X-ReplayGain-Applied` header; non-unity factor forces transcode; direct streams are never filtered).
  - Verification: Go 1.23.12 `go test ./... -count=1`, `go vet ./...` (incl. `TestMigrate0013ReplayGainAlbumFreshAndPre0012`, `TestPersistReplayGainAlbumRoundTripAndRescanPreserve`, `TestReplayGainLinearVectors`, `TestReplayGainPreferencesAllowlistAndValidation`, `TestSongReplayGainAlbumSerialization`, `TestSubsonicReplayGainAlbumGainAttribute`); Vitest `replayGain.test.ts` (mirrored vectors), `AudioController.replaygain.test.tsx` (one graph per element, mode/track gain updates, unity on off, volume preserved, no `replayGain` URL param, fallback), `PlaybackReplayGainCard.test.tsx` inside full `pnpm test` (930 passed, 11 skipped, token-drift green); `pnpm -r build` budget green (entry 370.7/380 KiB, total 960.5/970 KiB — total limit raised 960→970 KiB with entry 380 and lazy 350 unchanged). Live Chromium probe against Vite `:5511` + server `:3511` on tagged ffmpeg fixtures verified audio playing through one AudioContext/source/GainNode at factor `0.501187` (`-6 dB` track), live UI save to `off` updating GainNode to `1` with `sourceCalls` still `1` and audio uninterrupted, and zero console errors.
- **feat(opensubsonic): support `format`/`timeOffset` stream params and advertise `transcodeOffset` v1.** Native `/api/stream/{id}` and `/rest/stream.view` accept `format` (`mp3`/`aac`/`opus` explicit target overriding user `transcodeFormat`, or `raw` forcing exact original bytes with no ffmpeg even under `maxBitRate`/`timeOffset`/`replayGain`; unsupported formats ignored) and `timeOffset` (seconds, integer or fractional `0..2592000`; positive values force a transcode unless `raw`/`download`/`preload`, inserting `-ss` before `-i` via argv without shell). `preload=1` still never transcodes and `transcodeFallback=0` fail-closed 503 applies to all forced transcodes. Uncapped `opus` transcodes default to `-b:a 128k` (libopus rejects `-q:a 2`). `getOpenSubsonicExtensions` now returns `[{"name":"transcodeOffset","versions":[1]}]` in JSON and `<openSubsonicExtensions name="transcodeOffset"><versions>1</versions></openSubsonicExtensions>` in XML (still behind `/rest` auth; `formPost`, `songAnnotate`, `songLyrics` remain unadvertised). `DecideTranscodeWithOptions` delegates to shared `DecideTranscode` rules with `TranscodeDecision` fields unchanged.
  - Verification: Go `TestGetOpenSubsonicExtensions` (JSON/XML + forbidden extensions absent), `TestDecideTranscodeWithOptionsMatrix`, `TestFfmpegArgsWithOptions`, `TestRealFFmpegTimeOffsetAndVolumeGain` (ffprobe duration reduced by 6s offset; decoded PCM amplitude ratio ~0.25 for `volume=0.25`), `TestStreamFormatOffsetReplayGainAndPreloadContract`, `TestStreamFailClosedWithNewTranscodeParams`, `TestRestStreamFormatTimeOffsetAndReplayGain`, `TestSpec*`/`TestRouteInventory`/`TestClientResponseFields`; full Go and Vitest suites green, plus `pnpm test:gates` and `pnpm docs:check`. Live HTTP probes on `:3511` after scanning 2 FLAC + 1 MP3 with ReplayGain tags (`-6/-3`, `-9/-3`, `-4/-2` dB): `replayGain` and `replayGainAlbum` populated on `/api/songs` and `albumGain` on `/rest/getSong`; `/rest/stream.view?format=opus&timeOffset=5&maxBitRate=128` returned `OggS` bytes; `format=raw&maxBitRate=64` returned byte-identical original FLAC; `replayGain=track` and `replayGain=album` on transcodes returned `X-ReplayGain-Applied` `0.501187` and `0.794328` while `format=raw&replayGain=album` returned exact original bytes with no header; extension JSON/XML matched the shapes above.

## [3.1.40] - 2026-12-23

### Added

- **feat(covers): `size` thumbnails, bounded disk cache, and ETag/If-None-Match on cover art endpoints.** `/rest/getCoverArt.view` (all local image tiers including playlist mosaic and embedded art) and native `GET /api/cover-art/{id}` accept optional `size` (positive integer clamped to 32..1024, fit-downscaled JPEG q85 without upscaling; omitted/non-numeric/non-integer/`<= 0` keeps exact original bytes and Content-Type; external artist 302 redirects pass through unchanged). Non-redirect 200s carry a strong SHA-256 `ETag` with RFC 7232 weak `If-None-Match` (`W/`, lists, `*`) → 304 keeping `Cache-Control: private, max-age=86400`. Resized JPEGs are cached in `<DataDir>/cache/covers/` (256 MiB / 4096 entries LRU by mtime, content-hash + size keys, atomic temp+rename writes, graceful uncached fallback on disk errors). Scope and share-token authorization always run before cache lookup and 304 handling; `openapi.yaml` documents native `size` (`schema.ts` regenerated), `QUIRKS.md` R7 + Slice 5.2 delta section updated.
  - Verification: `server/internal/covercache/cache_test.go` (size/ETag parsing, JPEG/PNG/GIF/WebP resize dimensions and no-upscale, cache-hit encoder skip, corrupt entry regeneration, byte and entry LRU eviction, unwritable-dir fallback, orphan temp cleanup, concurrent writes), `opensubsonic/cover_thumb_test.go` and `catalog/cover_thumb_test.go` (cross-user cached-key + stolen ETag → 70/404 never 304/image, 401/404 share-token and anonymous checks, ETag/304 matrix on default and sized paths, mosaic resize/scope, invalidation, 302 bypass), full `go test ./... -count=1` and `go vet ./...` (Go 1.23.12), `pnpm -r build`, `pnpm test`, `pnpm test:gates`, `pnpm docs:check`, idempotent `contract:gen`.

## [3.1.39] - 2026-12-23

### Added

- **feat(playback): cross-device play-queue sync and web position save/resume.** Added `user_play_queues` migration (`0010_user_play_queues.sql`, ledger-safe after `0011`), one scope-filtered play-queue service exposed on native `GET`/`PUT /api/me/play-queue` (millisecond `positionMs`, optional `baseUpdatedAt` compare-and-set returning 409 with current server queue) and OpenSubsonic `savePlayQueue`/`getPlayQueue` (millisecond `position`, LWW overwrite, full-Child `entry` in JSON and XML). The signed-in web player now saves bookmarks in milliseconds on a ~12s/>=5s throttle plus keepalive flushes (pause, track change, hidden tab, `pagehide`) without scrobbling, restores once on metadata load with user-seek/skip precedence and a 3s near-end guard, and syncs the play queue automatically with a per-user last-synced marker and conflict backoff (no retry loops, isolated on user switch; guests/share links excluded).
  - Verification: Go 1.23.12 `go test ./... -count=1`, `go vet ./...`, `TestSpec*`/`TestRouteInventory`/`TestClientResponseFields` (incl. `0011`-already-applied ledger migration test); Vitest `continuity.test.ts`, `usePlaybackContinuity.test.tsx`, `AudioController.test.tsx` inside full `pnpm test` (904 passed, token-drift green); `pnpm -r build` (entry 369.2/380 KiB, total 956.1/960 KiB), `pnpm test:gates`, `pnpm docs:check`, idempotent `contract:gen`. Live HTTP round-trip probe on `:3211` (cookie + Subsonic token auth, `/rest` repeated `id` and XML `entry` shapes, ms exactness, 409 stale base, user/scope isolation, SQLite ledger `0010`+`0011` and zero play-count/history side effects) passed; Playwright headless Chromium probe on Vite `:5311` (`--autoplay-policy=no-user-gesture-required`) verified reload position/queue restore (~25.003s local-bookmark reload, 40s paused fresh-device server-queue adopt) and zero `getNowPlaying` pollution from `preload=1` preloader buffering.

## [3.1.38] - 2026-12-23

### Added

- **feat(opensubsonic): add legacy `getMusicDirectory` and `search2` `/rest` endpoints.** `getMusicDirectory.view` returns `directory` for active in-scope album ids (full `Song` children ordered by disc/track with `parent` = artist id), artist ids (`Album` children with `isDir:true`), and scoped `getMusicFolders` library-folder ids; missing/empty `id` answers code 10 and unknown/inactive/out-of-scope ids answer enveloped code 70. `search2.view` returns `searchResult2` with the exact `search3` DTOs, LIKE escaping/quote stripping, default count 20 clamped to 500, and empty-key omission; absent `query` answers code 10 while a present-empty `query=` keeps the `search3` browse semantics. Both enforce `user_libraries` scope and `active = 1` (`library_id IS NULL` admin-only).
  - Verification: `TestGetMusicDirectoryAlbumArtistFolderAndScope` (JSON/XML shapes, `getIndexes` id round-trip navigation, scope/inactive/NULL-library matrices) and `TestSearch2ShapeParamsAndScopeMatrix` (code 10 vs browse, disjoint libraries, `%`/quote handling, pagination, JSON/XML shapes, `search2`==`search3` parity) pass; full `go test ./... -count=1` and `go vet ./...` pass.
- **feat(opensubsonic): add `getLyricsBySongId` and serve real user avatars on `getAvatar`.** `getLyricsBySongId.view` (after `getLyrics` in the retrieval group, `QUIRKS.md` R11) returns OpenSubsonic `lyricsList.structuredLyrics` — synced tracks (`synced:true`, `start` ms on every line incl. 0, JSON `[{time,text}]` and LRC text both parsed) or plain fallback tracks (`synced:false`, no `start`), with `<line start="...">text</line>` chardata XML and E7 empty-list rules (`structuredLyrics: []` in JSON / no child elements in XML). Missing `id` answers code 10; inactive/nonexistent/out-of-scope songs answer code 70; `lang` is omitted (unlanguaged columns) and `lang` param ignored; `songLyrics` remains unadvertised in `getOpenSubsonicExtensions` (S3). `getAvatar.view` now serves avatar image bytes by `username` via `users.Service.LoadAvatar` with `Content-Type` and `Cache-Control: public, max-age=86400`, and plain-text 404 for missing/blank username, unknown user, or missing avatar file while staying behind `/rest` auth.
  - Verification: `lyrics_test.go` JSON/XML shape, scope, and empty-state tests and `TestGetAvatarRegistered` (real PNG bytes, headers, plain-404 cases, anonymous code 10) pass. Live Feishin GUI run (Feishin `/usr/bin/feishin` under Xvfb driven over Playwright CDP against a throwaway Sonarly server on port 3411) logged in with token auth, rendered Home (`Abbey Road`/`The Beatles`), Favorites from `getStarred` with ISO `starred_at` dates, and issued live `search3` searches returning `status:ok`; Symphonium and Music Assistant binaries are not installed on this host, and Feishin did not request `getMusicDirectory`/`search2`/`getLyricsBySongId`/`getAvatar` in these views, so those four endpoints are verified by protocol-shape/contract tests only.
- **feat(opensubsonic): keep `uploadRole` aligned with actual Subsonic upload support.** `getUser.view` keeps `uploadRole = isAdmin` (S4) deliberately: `/rest/upload.view` is not registered and `formPost` is not advertised, whereas non-admin native self-upload rights (`libraries.owner_user_id` on personal libraries via `/api/uploads`) are a separate surface and must not falsely advertise Subsonic upload capability. Decision and native-vs-Subsonic distinction recorded in `QUIRKS.md` S4 and post-P9b deviation #10.

### Changed

- **feat(opensubsonic): store real star timestamps in `starred_at` and source `albumArtists` from `album_artists`.** Migration `0012_starred_at.sql` adds nullable `starred_at TEXT` to `user_songs`, `user_albums`, `user_artists`, and `user_playlists` (uniform native upsert writes; backfills `starred = 1` rows to migration run time in ISO-8601 UTC millis and leaves `starred = 0` NULL). Both `/rest` `starEach` and native `interactions.upsertStar` set `starred_at` on new stars with `COALESCE(starred_at, now)` so re-starring preserves the original timestamp, and clear it to NULL on unstar. Song/album/artist `starred` fields serialize ISO-ms dates (epoch fallback only for NULL `starred_at` on starred rows) and `getStarred`/`getStarred2` sort `starred_at DESC, id ASC` per user. Song `albumArtists` is batch-loaded from `album_artists` (position order) with fallback to the song artists copy; JSON array and XML `<albumArtists id= name=>` tags are unchanged. `QUIRKS.md` X6/X7/T1/T4 and post-P9b deviations #6–#7 updated.
  - Verification: `migrate_0012_test.go` (fresh DB and DB pre-applied through `0011`, backfill vs NULL, ledger idempotence), `starred_at_test.go` (re-star idempotence, unstar NULL, legacy NULL fallback, two-user chronological order with explicit timestamps), `TestNativeFavoriteStarredAtTimestamps` (native song/album/artist/playlist parity), and `TestAlbumArtistsFromJunctionJSONAndXML` (multi-artist compilation order in JSON and XML + fallback) pass. Feishin live Favorites view rendered the starred track with real timestamps.

### Fixed

- **fix(opensubsonic): bind scope parameters before LIKE parameters in shared `search3`/`search2` search.** Factoring `search3` queries into shared `runSearch` exposed that non-admin text queries appended `like` before `artistScope`/`albumScope`/`songScope` params although scope `IN (?)` placeholders appear earlier in the SQL `WHERE` clause — binding `like` into `library_id IN (...)` and scope ids into `LIKE` and returning empty/wrong results for non-admins. Both endpoints now bind in textual placeholder order.
  - Verification: non-admin `TestSearch2ShapeParamsAndScopeMatrix` asserts `search2` and `search3` return identical non-empty scoped hits for a text query and never leak other-library or NULL-library rows; existing `search3` tests stay green; `pnpm docs:check` and `pnpm test:gates` pass.

## [3.1.37] - 2026-12-23

### Added

- **feat(users): self-service API keys and current-password-verified password rotation.** Authenticated users can list, create (named, SHA-256-only at rest, plaintext `snk_` token returned once on create), and revoke their own API keys under `/api/me/api-keys`; `last_used_at` stamps throttled at most once per 60s per key. `POST /api/me/password` verifies the current bcrypt hash outside the transaction, atomically updates both `password_hash` and AES-GCM `subsonic_password_encrypted`, invalidates other sessions while keeping the caller's current session, and leaves existing API keys active. Mint/revoke key and password routes require session cookie auth (`X-API-Key` callers get 403). Web profile settings expose API key management with copy-once reveal and confirmation-modal revoke, plus a password change form. Migration `0011_api_key_metadata.sql` adds `api_keys.name`, `api_keys.last_used_at`, and unique index `idx_api_keys_key_hash`.
  - Verification: `go test ./... -count=1` (self-service key lifecycle/ownership/throttle/password-rotation tests including Subsonic secret-box decryption and session semantics, `TestSpec*`, `TestRouteInventory`, `TestClientResponseFields`), `go vet ./...`, web Vitest `ApiKeysSection`/`PasswordForm` suites, `pnpm -r build`, `pnpm test:gates`, `pnpm docs:check`.
- **feat(users): self-service transcode format and bitrate preferences on playback settings.** `PATCH /api/me/playback` lets users update or clear (`null`) their own `transcodeFormat` (`mp3`/`aac`/`opus`) and `maxBitrateKbps` (64–320 kbps) using the same validation as admin user edits, with `GET /api/me` returning the current values. The bitrate remains a hard ceiling (`min(requested, userCap)`) on stream transcode decisions. Web Playback settings gains a Streaming quality card for format and bitrate, prefilled from `/api/me` and saved independently of Auto DJ drafts.
  - Verification: `go test ./... -count=1` (playback patch bounds/null-clear/mass-assignment tests and transcode ceiling clamp test, OpenAPI route coverage and generated `web/src/contract/schema.ts`), web Vitest `PlaybackTranscodeCard` suite, `pnpm --filter @sonarly/web token-drift`, 1440/768/390 live screenshots (dark and light).

## [3.1.36] - 2026-12-23

### Fixed

- **fix(users): implement `PATCH /api/me` profile self-update.** New `users/profile.go` handler/service updates only `name`, `surname`, and `email` (omitted fields unchanged; strings trimmed; empty strings or `null` clear to NULL), ignores mass-assignment keys (`isAdmin`, `password`, quotas, bitrates), and returns `{"user": ...}` matching `GET /api/me`. Added OpenAPI `patchMyProfile` + `ProfilePatch` schema, regenerated `schema.ts`, and `ProfileForm` submit Vitest coverage.
  - Verification: `go test ./internal/modules/users/ -run TestPatchProfile -count=1` passes (round-trip, partial/clear, non-admin mass-assignment protection, 401/400); `go test ./cmd/... -run TestSpec -count=1` passes; `pnpm --filter @sonarly/web contract:gen` regenerated; `ProfileForm.test.tsx` Vitest passes; live HTTP `PATCH /api/me` check on the probe server passed.
- **fix(playback): isolate preload requests from now-playing and transcode slots, and give web tabs distinct stream client ids.** `preload=1` or `preload=true` on native `/api/stream/{id}` and `/rest` `stream`/`download` skips `RecordStream` now-playing updates and never spawns ffmpeg (serves direct original bytes with normal Range support). Web player `streamUrl` passes a per-tab `sessionStorage` UUID in `c` (distinct now-playing clients per browser tab) and `transcodeFallback=0` on main and preload URLs; the hidden preloader adds `preload=1` without overloading `c`. Play-count/history behavior (written only by `Scrobble`) is unchanged.
  - Verification: `TestPreloadSkipsRecorderAndNeverSpawnsFFmpeg`, `TestStreamParamParsers`, and `TestRestStreamPreloadAndFailClosedChain` pass; `streamUrl.test.ts` and `AudioController.test.tsx` Vitest pass; live Playwright two-tab Chromium probe on ports 3111/5211 confirmed distinct per-tab `c` now-playing entries and unchanged now-playing while `preload=1` fetched the next track (HTTP 206 direct Range bytes).
- **fix(playback): negotiate fail-closed transcode startup via `transcodeFallback=0`.** Opt-in query param (native and `/rest` stream routes) answers HTTP 503 + `Retry-After` with zero original-file bytes when ffmpeg fails at spawn/pipe startup instead of the default R5 direct fallback. Absent/`1` keeps legacy fallback, `ErrSlotsFull` keeps 503 + `Retry-After`, and mid-stream handling is unchanged. Documented native stream params (`maxBitRate`, `download`, `c`, `preload`, `transcodeFallback`), updated `QUIRKS.md` R5, and corrected stale docs: `getBookmarks` is implemented (web resume from bookmarks remains unbuilt), `getMusicDirectory`/`search2` and unbuilt extensions no longer advertised, smart-playlist unknown-field rejection stated accurately, and preload cache warming no longer described as true gapless.
  - Verification: `TestTranscodeFailClosedPolicy` and `TestRestStreamPreloadAndFailClosedChain` pass; `pnpm docs:check` passes.

### Security

- **fix(interactions): authorize favorite/rating targets on native and OpenSubsonic writes.** Native `POST /api/favorites` and `/api/ratings` and `/rest` `star`/`unstar`/`setRating` now require active songs/albums/artists inside the caller's `user_libraries` scope (`library_id IS NULL` admin-only; admins global over active entities) via shared `library` scope predicates (`IsActiveEntityInScope`, `AlbumScopeCondition`, `ArtistScopeCondition`). Playlists require view access via `playlists.GetByID` + `playlists.Resolve` (`>= AccessView`). Native denials return 404 `{"error": ...}`; `/rest` denials return enveloped code 70 on HTTP 200 identically for out-of-scope, inactive, and nonexistent ids. Scope checks and writes run inside single transactions so multi-id `star`/`unstar` stays all-or-nothing and denied writes never touch junction rows or `songs.average_rating`. `QUIRKS.md` T1/T2 updated.
  - Verification: `TestNativeInteractionAuthorizationMatrix` and `TestOpenSubsonicStarringAndRatingScopeMatrix` (plus existing `interactions` and `opensubsonic` suites) pass; `pnpm test:gates` Go ring gate passes.
- **fix(opensubsonic): scope `getGenres` names and counts for non-admins.** Non-admins only receive genres with at least one active in-scope album or song, with `albumCount`/`songCount` computed over scoped active albums/songs; admins keep the exact global active query. `value` + counts wire shape and XML text mapping unchanged. Updated `QUIRKS.md` B10.
  - Verification: `TestGetGenres`, `TestGetGenresAdminGlobal`, `TestGetGenresDisjointLibraryUsers`, and `TestGetGenresXMLValueAsText` pass.

## [3.1.35] - 2026-12-23

### Changed

- **docs(changelog): switch to Keep a Changelog in root `CHANGELOG.md`.** Retired the per-change fragment archive (`docs/changelog/entries/`, generated month pages, and `pnpm changelog:build`); historical fragments were condensed into `## YYYY-MM` monthly summary sections below (full original detail remains in git history at pre-fold commit `5b4b5c4`), with no separate `.archive` files, and `scripts/changelog.mjs` is now a Keep a Changelog format gate run by `pnpm docs:check` and CI. New entries are hand-written under `## [Unreleased]` (`Added`/`Changed`/`Deprecated`/`Removed`/`Fixed`/`Security`) and promoted to `## [X.Y.Z] - YYYY-MM-DD` in a `chore(release)` commit when tagging `v*`.
  - Verification: `node scripts/changelog.mjs` and `node --test scripts/changelog.test.mjs` pass; `node scripts/check_docs_links.mjs` passes; summary bullet count verified equal to source bullet count before writing `CHANGELOG.md`.
- **feat(web): align UI with RosellRamos design-system LAW and enforce the rules in machine gates.** Canonical M3 `--elevation-0..5` shadow tokens and `shadow-card`/`shadow-popover`/`shadow-modal` Tailwind keys replace all raw Tailwind `shadow-sm..2xl` utilities; static cards ride level-1 `shadow-card` at rest (never growing on hover); `popover` radius token moves 8px → 4px per the M3 menu ruling. `hover:scale-105` on play/cover/swatch buttons replaced with brightness hover (press scale and the registered card cover zoom kept); selected toggle chips use `primary-container` without hover accent darkening. Touch targets raised to the 48px floor (coarse-pointer 44px bumps, sub-48px `min-h` values, `.hit-area` on accent swatches, 48px transport icon boxes), and `ProfileForm`/`Setup` name grids stack to one column on phones. `token-drift.mjs` now gates these plus radius tokens, Tailwind `rgb(from …)`/`hsl(var(…))` variable-format matching, bare dialogs, banned UI libraries, and single appearance writer — running inside `pnpm test` and `publish-docker.yml`'s per-push thin gate; Playwright bridge e2e now runs in CI (`design-bridge-e2e`). Canonical `docs/img/screenshots/` recaptured to match.
  - Verification: `token-drift.test.mjs` (detectors + real-tree zero baseline) and full web Vitest suite pass; Playwright `test:e2e` bridge spec passes; `pnpm -r build` and `pnpm docs:check` pass; live Playwright sweep at 1440/768/390 (light/dark + 390px coarse touch pass) recorded zero page errors, horizontal overflow, unnamed buttons, or missing `alt` on the swept surfaces.

### Fixed

- **fix(web): unify button label foreground aliases and make the shadcn bridge spec pass in real browsers.** `--primary-foreground` and `--destructive-foreground` now resolve via `hsl(var(--md-sys-color-on-primary))` / `hsl(var(--md-sys-color-on-error))` instead of the seed-tinted `--background` alias, matching `--md-sys-color-on-primary` exactly. The bridge spec's color equality and WCAG contrast math rasterize colors through a 1×1 canvas (Chrome serializes relative-color utilities as `color(srgb …)` which the old string/regex parser misread); new assertions cover solid destructive button contrast, the 4px popover radius, and the level-3 dialog shadow token.
  - Verification: `pnpm --filter @sonarly/web test:e2e` passes (2/2 specs across dark, light, and accent-switch matrices); `token-drift` passes with the new `tailwind-color-type` gate.

## 2026-12

### Added

- Personal library self-uploads and per-user GB storage quotas.
- Module boundary gates (Go rings + web feature contexts).
- Auto-provisioned per-user private libraries with auto-heal.
- Configurable song-list columns.
- Track-list cover thumbnails.

### Changed

- docs: audit and refresh repository and product docs against docs-generator, recapture current screenshots, and fix compose/.env pass-through.
- docs(design-system): make the RosellRamos design-system skill mandatory for all web UI work.
- docs(changelog): align repository and product docs with the docs-generator schema.
- `libraries` module folded into `library`.
- Host music path variable renamed `MUSIC_LIBRARY_PATH` (compose `.env`).
- Fleet skills consolidated.
- CI/CD: `:nightly` now publishes on every shippable push to `main`.
- Manual-dispatch workflows gained `git-ref` inputs with fail-loud guards.
- CI restructured to the fleet RosellRamos GitHub Actions pattern.
- Theme: one seed, whole scheme (fleet ruling 2026-12-09) — the accent now tints every surface in BOTH modes.
- Design-token drift gate: registered exception for the tinted-alias seam.
- `pnpm install && pnpm -r build` (bundle budget clean) + `pnpm test` (108 files, 821 tests green — including the token-drift gate at its widened seam and the theme-contrast suite over the tinted ladders).

### Fixed

- fix(web): top bar brand text no longer overlaps the library selector.
- fix(web): upload dialog defaults to the active uploadable library, then the personal library.
- Cross-library move detection and watcher scans stay library-scoped.
- Long track titles no longer push other columns off-screen or overlap adjacent metadata.
- Full UI/UX audit remediation.
- Ops(deployment): the live stack moves from `:latest` (stable semver) to the `:nightly` channel — the scheduled CI build of main's head.
- Ops(deployment): the live deployment moves from the repo checkout to the fleet stacks folder (`/etc/periphery/stacks/sonarly/`) — fleet-wide shape (owner 2026-11-16): every live stack lives in its periphery stacks folder, checkouts stay off the prod host, development happens on the desktop (`baymax`). Komodo run directory follows; `auto_update` stays on.
- Docs(agents): gate economics + host memory discipline in `agents/development-conventions.md`.
- Dark and OLED themes: cream ground under near-white text (login visibility).
- Smart-playlist compiler test suite green again.
- Latent-invalid `color-mix` expressions now parse.

### Removed

- Dead web dependencies and orphaned spike modules.

## 2026-10

### Added

- Songs now carry their stream codec and a Dolby Atmos flag, probed in pure Go.
- `sonarly tag-genres` CLI subcommand.
- Remove from playlist in the row context menu.
- Menu typeahead.
- Add to playlist from anywhere.
- Settings → About.
- Font preloads.
- Concurrent-session discipline for agent fleets.
- Public signup (opt-in).
- Brand identity — Signal Archive.
- App fully aligned to the brand.

### Changed

- UI aligned with the RosellRamos design system's rulings.
- Icon-only buttons are circles.
- Buttons are at least as wide as they are tall.
- The live deployment collapsed into the checkout.
- Git history rewritten — every live compose file scrubbed.
- Native selects are now the design system's dropdown field.
- Checkboxes carry the same interaction contract everywhere.
- Buttons are now full pills (corner-full 9999px).
- Hairlines are uniform.
- `.agents/design-overrides.md` gains the NowPlaying translucency exception entry.
- The "no playlists yet" picker state.
- Selection idioms unified.
- Loading feedback follows the design-system choreography.
- Accent stays off chrome.
- `.agents/design-overrides.md` gains entries for the conventions the audit surfaced: the sidebar/player-bar surface step, the full-pill Login button, the `rounded-full` pill convention, the statistics proportional data-bar tint, and the card hover scrim.
- Upload modal.
- Sidebar playlist order.
- `docs/api.md` now enumerates the playlist endpoints, including the new append endpoint and the replace (`PUT …/songIds`) vs append (`POST …/songs`) membership semantics.
- Tighter page gutters on phones.
- Fetch-metadata/lyrics modal icon buttons lose their `shadow-sm`.
- Card grid-item recipe registered as a design override.
- Type scale completes.
- Queue popover focuses on open.
- Corner radii fully on tokens.
- Design-token drift gate.
- Segmented controls off pills and sharp corners.
- Design-system alignment pass.
- Accent picker rework.
- Song API responses no longer embed lyrics.

### Fixed

- Top bar chrome fixes.
- Popup surfaces no longer carry borders.
- Tag spellings that resolve to one artist/genre/composer row no longer fail the import.
- MP4 probe falls back to the mvhd duration when the track mdhd carries none.
- Files with an empty GENRE tag field import again.
- Playlist cover mosaic order was unstable.
- OpenSubsonic playlist covers render as the 2x2 grid.
- Album genre cache backfills when a tagged file arrives.
- OpenSubsonic playlists load in Feishin.
- OpenSubsonic playlist covers load in external clients.
- Context menus work across the artist page.
- No file-delete entry in playlist track lists.
- "Remove from playlist" shows its icon.
- Compilation albums no longer shatter into one album per track artist.
- Keyboard and screen-reader gaps.
- Interactive-state coverage.
- Dialogs.
- Destructive actions.
- Design-system audit 2026-10-18 — Criticals.
- Player bar height is a single source of truth.
- Mobile nav drawer respects the notch.
- Virtualized card grids no longer change column count with list length.
- Touch-target floor (≥44px) closes its last gaps.
- Card titles are semibold as documented.
- Statistics time-range pill loses its drop shadow.
- Accent contract trimmed to the shipped palette.
- Playing-row highlight and statistics surfaces follow the spec.
- Bulk song delete no longer uses `window.confirm`.
- Accent palette classes silently missing from production builds.
- Now Playing crashed on every track change while the overlay was open.
- Auto-DJ controls on huge queues.
- Now Playing's queue view stalled on huge queues.
- Library sections took seconds to open.
- Queueing tracks the library can no longer stream.
- "Play random" broke the player on large libraries.
- Smart playlist "is not" rules emptied playlists when a value was unset.
- Genre, Label, and Composer pages showed your whole library instead of the filtered set.
- API responses are gzipped.
- Albums-page shuffle request fan-out.
- "Play random" only picked from the first ~500 alphabetical entries.

## 2026-09

### Added

- Years panel.
- Settings → Library.
- Multi-track download.
- Link-share download permission.
- Smart playlist resolution mode (playlist-level): "Shared track list" resolves user-scoped rules (rating, loved, play count, last played) against the owner's data so every viewer receives the same curated track list (default), while "Live query" re-resolves against each viewer's own data; selectable in the playlist modal and via `resolveMode` on the playlist API.
- Smart playlist rule fields: album type (`albumType`) and bit depth (`bitDepth`), with album-type autocomplete in the rule editor.
- Playlist sharing modal: visibility cards (private / specific users / public / link), shareable link with copy button, and per-user shares with view/edit roles (`GET /api/users/lookup`, owner-only shares list on the playlist detail response).
- Performance indexes (migration 044): `songs(checksum)`, `songs(library_id)`, `albums(name)`.
- MusicBrainz metadata lookup in the edit and fetch-metadata modals.
- Multi-value artist and genre support with pill-list editing.
- Mobile navigation drawer, mobile search affordance, responsive player bar, and a skip-to-content link.
- Media Session API integration: OS/keyboard media keys and lock-screen metadata for the web player.
- LRC library integration for fetching synced lyrics.
- Login throttling against brute force, session regeneration on login/setup, session invalidation on user delete/demote, and a periodic expired-session sweep.
- Full anonymous access for link-shared playlists: `/playlists/:id?shareToken=…` renders a guest view (cover grid, track list, playback) without an account; cover-art and the new `/api/stream/:id` endpoint authorize the token scoped to the linked playlist's own songs.
- Explicit content filtering with per-user blur/title preferences.
- Composer and label detail pages (`/composers/:name`, `/labels/:name`) backed by new `composer`/`label` filters on `/api/songs` and a `label` filter on `/api/albums`.
- Auto DJ toggle in the now-playing view.
- Album-level cover art management and propagation to songs.
- Album type support: `albums.album_type` column (migration 045), populated from the `RELEASETYPE` tag on scan, editable in the metadata editor with a suggestion dropdown (`/api/suggestions?field=albumType`), and shown on the album page.

### Changed

- Settings and admin settings are staged, not auto-saved.
- Track header Edit is not admin-gated.
- Sidebar.
- Player bar.
- List rows.
- Entity headers.
- Complete server rewrite in Go and production cutover. The TypeScript server (`packages/server`) has been removed from the codebase; the Go server in `server/` is the only server.
- Web client: domain types migrated from the retired `@sonarly/shared` package into `web/src/types/`; OpenAPI-generated contract client (`src/contract/`) consumed via react-query.
- OpenSubsonic compatibility preserved per `.audits/opensubsonic-quirks.md` (62 observed production quirks, all implemented).
- The Go binary serves everything.
- Server rewritten in Go 1.23.
- Deployment.
- Database migrations consolidated.
- Renamed album type to release type everywhere: `Album.albumType` → `releaseType`, `albums.album_type` → `release_type` (migration 049), smart-playlist rule field `albumType` → `releaseType`, UI labels "Album type" → "Release type", and `/api/suggestions?field=releaseType`. Stored smart-playlist rules referencing the old field are rewritten automatically by the migration; API clients sending `albumType` must update.
- Web API client moved to `src/lib/api.ts`; all pages route loading/error/empty states through `PageState`.
- Upload moved from the top bar into the user menu (between Statistics and Settings); the library selector collapses to an icon on narrow screens and the top-bar grid no longer squeezes the wordmark.
- Unified artists, composers, and labels into dedicated tables.
- Transcode bitrate math corrected (stored bits/sec vs kbps comparisons).
- The Auto DJ toggle moved from the Now Playing tab header into the queue action row, beside Clear queue / Save as playlist.
- Synced lyrics editor rebuilt as a vertical waveform timeline: the song's waveform (decoded client-side) scrolls under a pinned center "now" line, lyric lines are pills tethered to their timestamp by a connector and dot, click a pill to edit its text in a modal, drag to retime, and an insert button adds a pill at the current position. Full-screen on phones; LRCLIB auto-fill kept.
- Statistics view redesigned: hero listening-time band with gradient display numeral and count-up, segmented range control, animated genre/year bars, interactive donut with synced legend hover, ranked top lists with proportional play-count bars, and staggered section reveals (all reduced-motion safe).
- Sleep timer in the player bar (5–60 minutes or end of track) with a live countdown; pauses and notifies when it fires.
- Sidebar playlists have right-click/long-press menus (play, shuffle, play next, add to queue, edit, share, delete with confirmation); track/album/artist menus gained go-to and shuffle actions.
- Semantic `danger`/`success`/`warning`/`info` colors are now Tailwind theme colors mapped to per-mode tokens (previously hardcoded or unreachable).
- Scrobbling now fires at a 50%/4-minute threshold instead of on play start; OpenSubsonic `scrobble.view` honors `submission=false`.
- Save the current queue as a playlist from the queue panel or the player bar's new track-actions menu (go to album/artist, save queue).
- Refreshed now-playing layout with favorite/rating controls and improved metadata links.
- Playlist type is a Standard/Smart pill selector in the playlist modal: smart→standard keeps the current tracks as members (with confirmation), standard→smart clears members (with confirmation), and the query builder only shows in smart mode. Visibility was removed from edit modals — it's managed by sharing.
- Playlist sharing reworked into a two-tab modal: Members (public toggle for read access by all users, per-user list with view/edit role dropdowns, add-user search) and Share links (generate/regenerate/revoke tokenized links).
- OpenSubsonic XML responses now use attribute-based serialization matching the Subsonic schema; `getAlbumList` types order correctly; song `path` is library-relative.
- Now Playing redesign: responsive hero layout (stacked, scrollable on narrow windows), cover scale-in transition, segmented Queue/Lyrics tabs, accent play button hierarchy, distance-faded synced lyrics, and narrow-safe queue modal.
- Library selector moved from the top bar to the top of the sidebar (and the mobile nav drawer), ending the narrow-screen overlap; the top bar is now just logo, search, and user actions.
- Home carousel: cover size capped on narrow screens, album titles clamp to two lines with ellipsis (full name in tooltip), and slide boxes can no longer overflow into neighbors.
- Home carousel: "Featured albums" is now a section header above the carousel (matching ScrollRow headers), and the album text block top-aligns with the cover instead of bottom-aligning.
- Gapless playback aid: the next track (shuffle/repeat aware) is preloaded on a hidden audio element in the last 30s so transitions are seamless; works for guest share-link streams too.
- Deep links into playback: `/now-playing/<playlist|album|genre>/<contextId>/<songId>` is a true overlay route — opening Now Playing pushes the URL (context + current track), the track id updates as songs change, closing returns to the context page, and refreshing or sharing the link resumes that song in its context. Now Playing shows a copy-link button when the queue's origin is known. Clicking a track in a playlist/album queues the whole context from that track instead of the single song. Guest share links support `/now-playing/playlist/<id>/<songId>?shareToken=…` (playback starts in the guest player bar).
- Auto DJ: sharpened modes (Similar / Random / Smart), new settings — exclude-recently-played window (24h/7d/30d), prefer favorites, and a familiar↔adventurous discovery dial; config changes refill the DJ queue immediately; DJ suggestions moved to a POST body.
- Anonymous share links now work for smart playlists too (token grants resolve smart rules, cached 30s).
- Accessibility overhaul: focus trap in modals, keyboard support for star ratings/context menus/tabs, visible focus rings on sliders and inputs, `role="status"`/`role="alert"` page states via the upgraded `PageState`, touch-device reveal for hover-only actions (`.hover-reveal`), larger touch targets, per-theme `color-scheme`, and a global reduced-motion dampener.

### Fixed

- Sidebar settings apply again.
- Settings/Admin tabs.
- Dates render day-first (DD/MM/YYYY, 24h) everywhere.
- Conflicting files card.
- Non-admins regained track Edit access in the header (the ⋯ menu composition no longer routes Edit through the admin filter).
- Entity headers.
- OpenSubsonic API: `getPodcasts`, `getNewestPodcasts`, and `getInternetRadioStations` now return valid empty collections instead of 404, so clients that sync podcasts/radio stations (Music Assistant enables both by default) succeed with zero items.
- OpenSubsonic API: `getLyrics` now returns the schema-shaped `{value, artist, title}` object instead of a bare string, which crashed Music Assistant track syncs.
- OpenSubsonic API: `getAlbumInfo`/`getAlbumInfo2` now return the standard `albumInfo` element (the non-standard `albumInfo2` key crashed Music Assistant album syncs with `KeyError: 'albumInfo'`), and the previously unimplemented `getAlbumInfo` endpoint is available as an alias. Bogus cover-art id values were dropped from `smallImageUrl`/`largeImageUrl`.
- OpenSubsonic API: song responses now also include the legacy `isrc` alias alongside `isrcs` so clients that only read the older field (e.g. Music Assistant via py-opensonic) receive ISRCs.
- OpenSubsonic API: `replayGain` in song responses is now emitted as the spec-shaped ReplayGain object (`{ "trackGain": … }`) instead of a bare number, which caused Music Assistant library syncs to fail with a `SearchResult3` validation error.
- Shared and public viewers of rating-based smart playlists (e.g. the Curated Hits series) now receive the owner's curated track list instead of an empty list resolved against their own unrated library.
- Tag writer: OGG cover art base64, duplicate MP3 APIC frames, m4a cover format, mutagen hang timeout.
- Synced lyrics editor opened trapped inside the Now Playing panel (no portal), collapsing the waveform area so neither waveform nor existing pills rendered; it now portals to the body and opens scrolled to the first lyric line.
- Smart playlists sorted by joined fields (album, artist, genre, …) failing with SQL errors.
- Session expiry comparison bug that kept sessions valid up to ~24h past expiry.
- Search error state never displayed (infinite loading), Auto DJ stale-add race, empty-queue "Play next" stranding tracks.
- Scanner deactivating the whole library when a drive is unmounted; library path prefix matching (`/music` claiming `/music2`); dotfile ingestion of temp files.
- Scanner album type now prefers the `soundtrack` marker in multi-value `RELEASETYPE` tags (e.g.
- Path traversal in chunked uploads (`fileId`/`relativePath` validation).
- Listening time always showed 0m: web scrobbles never sent `durationListened`, so every `listening_history` row had NULL duration.
- Library-scoped home and search queries binding parameters in the wrong order (500s/empty results).
- Duplicate-replace flow could overwrite an unrelated library file and delete the matched one.

### Removed

- Now Playing.
- The `server/testparity` request-parity harness (it compared against the retired TypeScript server and was removed with it).
- `packages/server` (TypeScript/Fastify backend), `packages/shared`, `docker/Dockerfile.server`, `docker/Dockerfile.dev`, and the old compose examples.
- Legacy Subsonic plaintext/`enc:` password authentication (use token/salt or API keys).
- Dropped the inline insecure-connection warning from login and setup pages.
- Dead `cover_art` text columns on `songs`/`albums` (migration 046), dead code paths (`api-keys` generators, scan-repository helpers, `listening-stats` repository, `readTags` alias), the duplicate `/songs` page, and the unimplemented Album Types nav entry.

## 2026-07

### Added

- User accounts with admin/regular roles and cookie-based sessions.
- Settings for retention, artist image sync, and organization pattern.
- React + Vite + Tailwind web management UI.
- Playlist support (manual and smart) with sharing and visibility controls.
- Lyrics display and editing (plain and synced).
- Library management, file watching, and periodic background scans.
- Initial self-hosted music server with OpenSubsonic-compatible `/rest` API.
- Ingest/review workflow for importing new music.
- Genre hierarchy and year-based discovery.
- Favorites, ratings, and listening history.
- Duplicate detection and resolution.
- Cover art and artist image caching.
- Auto-organization of files into a configurable path pattern.
