### v0.6.0 — Changed

- Renamed album type to release type everywhere: `Album.albumType` → `releaseType`, `albums.album_type` → `release_type` (migration 049), smart-playlist rule field `albumType` → `releaseType`, UI labels "Album type" → "Release type", and `/api/suggestions?field=releaseType`. Stored smart-playlist rules referencing the old field are rewritten automatically by the migration; API clients sending `albumType` must update.
