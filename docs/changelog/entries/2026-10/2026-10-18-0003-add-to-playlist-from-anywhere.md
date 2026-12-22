### v3.1.5 — Added

- **Add to playlist from anywhere**: the context menus on tracks (single and multi-selection), albums, and artists gain "Add to playlist", opening a picker modal where one or more playlists can be selected (smart playlists excluded — their membership is rule-driven). Songs can also be dragged from any song list (tracks, search, artist, album, playlist) onto a sidebar playlist entry. Backed by the new `POST /api/playlists/{id}/songs` endpoint: union append, existing order preserved, duplicates always skipped.
