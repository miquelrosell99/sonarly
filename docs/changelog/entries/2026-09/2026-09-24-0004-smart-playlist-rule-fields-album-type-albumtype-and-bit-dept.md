### v0.5.0 — Added

- Smart playlist rule fields: album type (`albumType`) and bit depth (`bitDepth`), with album-type autocomplete in the rule editor.
- Multi-value artist and genre support with pill-list editing.
- MusicBrainz metadata lookup in the edit and fetch-metadata modals.
- LRC library integration for fetching synced lyrics.
- Album-level cover art management and propagation to songs.
- Auto DJ toggle in the now-playing view.
- Explicit content filtering with per-user blur/title preferences.
- Album type support: `albums.album_type` column (migration 045), populated from the `RELEASETYPE` tag on scan, editable in the metadata editor with a suggestion dropdown (`/api/suggestions?field=albumType`), and shown on the album page.
- Playlist sharing modal: visibility cards (private / specific users / public / link), shareable link with copy button, and per-user shares with view/edit roles (`GET /api/users/lookup`, owner-only shares list on the playlist detail response).
- Media Session API integration: OS/keyboard media keys and lock-screen metadata for the web player.
- Composer and label detail pages (`/composers/:name`, `/labels/:name`) backed by new `composer`/`label` filters on `/api/songs` and a `label` filter on `/api/albums`.
- Mobile navigation drawer, mobile search affordance, responsive player bar, and a skip-to-content link.
- Login throttling against brute force, session regeneration on login/setup, session invalidation on user delete/demote, and a periodic expired-session sweep.
- Performance indexes (migration 044): `songs(checksum)`, `songs(library_id)`, `albums(name)`.
- Full anonymous access for link-shared playlists: `/playlists/:id?shareToken=…` renders a guest view (cover grid, track list, playback) without an account; cover-art and the new `/api/stream/:id` endpoint authorize the token scoped to the linked playlist's own songs.
