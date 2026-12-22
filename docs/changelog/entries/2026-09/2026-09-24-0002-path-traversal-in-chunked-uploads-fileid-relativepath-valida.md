### v0.5.0 — Fixed

- Path traversal in chunked uploads (`fileId`/`relativePath` validation).
- Session expiry comparison bug that kept sessions valid up to ~24h past expiry.
- Library-scoped home and search queries binding parameters in the wrong order (500s/empty results).
- Smart playlists sorted by joined fields (album, artist, genre, …) failing with SQL errors.
- Duplicate-replace flow could overwrite an unrelated library file and delete the matched one.
- Scanner deactivating the whole library when a drive is unmounted; library path prefix matching (`/music` claiming `/music2`); dotfile ingestion of temp files.
- Tag writer: OGG cover art base64, duplicate MP3 APIC frames, m4a cover format, mutagen hang timeout.
- Search error state never displayed (infinite loading), Auto DJ stale-add race, empty-queue "Play next" stranding tracks.
- Listening time always showed 0m: web scrobbles never sent `durationListened`, so every `listening_history` row had NULL duration. The player now reports seconds listened + completion, and migration 047 backfills existing plays from song durations.
- Synced lyrics editor opened trapped inside the Now Playing panel (no portal), collapsing the waveform area so neither waveform nor existing pills rendered; it now portals to the body and opens scrolled to the first lyric line.
- Scanner album type now prefers the `soundtrack` marker in multi-value `RELEASETYPE` tags (e.g. Picard's `album; soundtrack`) instead of always taking the primary type, so soundtrack releases are classifiable.
