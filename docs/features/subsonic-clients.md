# Subsonic clients

Connecting third-party Subsonic and OpenSubsonic apps to your collection. Endpoint details and known gaps are listed in the [API reference](../api.md#opensubsonic-api-rest); browser playback is in [the player](player.md).

## Subsonic clients

Point any Subsonic/OpenSubsonic client at `http://<host>:4533/rest` and log in with your Sonarly username and password using **token authentication** (the client's default "Subsonic" auth mode; username + password, client generates token+salt). Clients tested include Feishin, Symphonium, and Music Assistant; see [api.md](../api.md#opensubsonic-api-rest) for the endpoint surface and known gaps.

Two things to know:

- Each user only sees the libraries assigned to them — the same boundary as the web UI.
- Rotating `SESSION_SECRET` invalidates every stored Subsonic password (it seals them); clients must be re-authenticated after a secret change. See [troubleshooting.md](../troubleshooting.md).

## Not there yet

- The OpenSubsonic podcast and internet-radio endpoints return valid empty collections — podcast downloads and radio station management are not built.
- `getBookmarks` returns an empty list to Subsonic clients.
