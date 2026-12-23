# Subsonic clients

Connecting third-party Subsonic and OpenSubsonic apps to your collection. Endpoint details and known gaps are listed in the [API reference](../api.md#opensubsonic-api-rest); browser playback is in [the player](player.md).

## Subsonic clients

Point any Subsonic/OpenSubsonic client at `http://<host>:4533/rest` and log in with your Sonarly username and password using **token authentication** (the client's default "Subsonic" auth mode; username + password, client generates token+salt). Clients tested include Feishin, Symphonium, and Music Assistant; see [api.md](../api.md#opensubsonic-api-rest) for the endpoint surface and known gaps.

Two things to know:

- Each user only sees the libraries assigned to them — the same boundary as the web UI. This applies to `star`/`unstar`/`setRating` (inactive, out-of-scope, or unknown ids answer code 70 identically and write nothing), `getGenres` (non-admins get only genres with in-scope active albums/songs and scoped counts), `getMusicDirectory` (artist/album/library-folder ids), `search2`, and `getLyricsBySongId`.
- **Cover art thumbnails (`getCoverArt.view`):** pass optional `size` (positive integer clamped to **32..1024** pixels) to get a fit-downscaled JPEG (quality 85, aspect ratio kept, never upscaled); omitting `size` (or sending non-numeric, non-integer, or `<= 0` values) returns the original image bytes unchanged. Local image hits carry an `ETag` and answer `If-None-Match` with `304 Not Modified` (empty body, `Cache-Control: private, max-age=86400` kept); external artist-image `302` redirects pass through unchanged. Resized thumbnails are cached on disk (bounded to 256 MiB / 4096 files under `<DataDir>/cache/covers/`), but your library and playlist access are always checked before any cached file or `ETag` match — an out-of-scope cover still answers code 70.
- **Favorites, lyrics, and avatars:** starred songs/albums/artists carry real ISO-8601 star timestamps (`starred_at`), and `getStarred`/`getStarred2` list newest-starred first (re-starring an already-starred item keeps its original date). Song `albumArtists` lists the album's `album_artists` entries. `getLyricsBySongId.view` returns structured lyrics (`lyricsList.structuredLyrics` — synced line start times in ms or plain lines) for clients that call it directly, and `getAvatar.view?username=` serves user avatars.
- `getBookmarks` returns your stored playback-position bookmarks in milliseconds (`createBookmark`/`deleteBookmark` write them); bookmarks whose song left your scope return without an `entry` child. The signed-in web player also saves playback positions to these bookmarks and resumes from them alongside cross-device queue positions.
- `savePlayQueue` and `getPlayQueue` read and write your per-user cross-device play queue (the same queue as the web player). Pass song ids as repeated `id` params, optional `current` song id and `position` in milliseconds (`savePlayQueue` is last-writer-wins overwrite; position unit is milliseconds). `getPlayQueue` returns `playQueue` with `current` (omitted when empty), millisecond `position`, `changed`, `changedBy`, and full-`Child` `entry` songs (`entry: []` in JSON / no `<entry>` elements in XML when empty), filtered to your active in-scope songs. See [the player](player.md#cross-device-resume-and-play-queue) for resume and sync rules.
- Rotating `SESSION_SECRET` invalidates every stored Subsonic password (it seals them); clients must be re-authenticated after a secret change. See [troubleshooting.md](../troubleshooting.md).

## Not there yet

- The OpenSubsonic podcast and internet-radio endpoints return valid empty collections — podcast downloads and radio station management are not built.
- OpenSubsonic extensions are not advertised (`getOpenSubsonicExtensions` returns an empty list): `formPost` (and `/rest` upload — `uploadRole` stays tied to admin role, separate from native personal-library uploads), `transcodeOffset` (`timeOffset`), `songAnnotate`, and `songLyrics` advertisement are not enabled, though `getLyricsBySongId.view` itself works when called directly.
