# Favorites and ratings

Per-user stars and half-star ratings on music, stored against your account rather than written into audio tags. Ratings and loved flags also feed [smart playlists](smart-playlists.md) and the player's [Auto DJ](player.md).

## Favorites and ratings

Star (favorite) and rate songs, albums, artists, and playlists from their cards, rows, or detail pages — controls sit on the artwork (hover on desktop, always visible on touch). Ratings run 0–5 in half-star steps. These are per-user: your ratings are yours, and smart playlists can use them.

Writes are authorized against your library scope and the playlist access policy: songs, albums, and artists must be active and inside your assigned libraries (`library_id` NULL content is admin-only; admins are global over active items), and playlists must be viewable by you (owner, shared with you, or public). Missing, inactive, or inaccessible ids answer 404 `{"error": "..."}` on `/api/favorites` and `/api/ratings` (and enveloped code 70 on OpenSubsonic `star`/`unstar`/`setRating`) without creating junction rows or changing averages. Song ratings still recompute the shared `songs.average_rating` from all users' ratings.

## Not there yet

- Ratings step in half-stars (0–5) and are per user — they do not edit embedded file ratings on disk.
