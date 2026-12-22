### v0.6.0 — Added

- Smart playlist resolution mode (playlist-level): "Shared track list" resolves user-scoped rules (rating, loved, play count, last played) against the owner's data so every viewer receives the same curated track list (default), while "Live query" re-resolves against each viewer's own data; selectable in the playlist modal and via `resolveMode` on the playlist API.
