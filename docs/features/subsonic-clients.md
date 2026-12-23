# Subsonic clients

Connecting third-party Subsonic and OpenSubsonic apps to your collection. Endpoint details and known gaps are listed in the [API reference](../api.md#opensubsonic-api-rest); browser playback is in [the player](player.md).

## Subsonic clients

Point any Subsonic/OpenSubsonic client at `http://<host>:4533/rest` and log in with your Sonarly username and password using **token authentication** (the client's default "Subsonic" auth mode; username + password, client generates token+salt). Clients tested include Feishin, Symphonium, and Music Assistant; see [api.md](../api.md#opensubsonic-api-rest) for the endpoint surface and known gaps.

Two things to know:

- Each user only sees the libraries assigned to them — the same boundary as the web UI. This applies to `star`/`unstar`/`setRating` (inactive, out-of-scope, or unknown ids answer code 70 identically and write nothing) and `getGenres` (non-admins get only genres with in-scope active albums/songs and scoped counts).
- `getBookmarks` returns your stored playback-position bookmarks (`createBookmark`/`deleteBookmark` write them); bookmarks whose song left your scope return without an `entry` child. Web resume from bookmarks is a separate unbuilt feature (see [the player](player.md#not-there-yet)).
- Rotating `SESSION_SECRET` invalidates every stored Subsonic password (it seals them); clients must be re-authenticated after a secret change. See [troubleshooting.md](../troubleshooting.md).

## Not there yet

- The OpenSubsonic podcast and internet-radio endpoints return valid empty collections — podcast downloads and radio station management are not built.
- Legacy `getMusicDirectory` and `search2` endpoints are not implemented (use `getIndexes`/`getAlbum` and `search3`).
- OpenSubsonic extensions such as `formPost`, `transcodeOffset` (`timeOffset`), and `songAnnotate` are not advertised or implemented, and `getLyricsBySongId` is not exposed on `/rest` (plain lyrics via `getLyrics` are available).
