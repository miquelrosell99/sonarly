# Browsing and search

The catalog views and top-bar search for finding music in your assigned libraries. For the surrounding chrome (sidebar, top bar, player bar, keyboard behavior), see [the web interface](web-interface.md); for playing a result, see [the player](player.md).

## Browsing

The sidebar is the front door:

- **Home** — a hero of featured albums plus rows: most played, random albums, recently added, recently played.
- **Albums / Tracks** — the full catalog as cards or a sortable list.
- **Album Artists / Artists** — album-artist view and track-artist view (with bios and images where available).
- **Genres** — the genre tree, including sub-genres.
- **Years** — browse by release year.
- **Composers / Labels** — for classical and electronic collections (hidden from the sidebar by default; enable them in Settings → Sidebar).

Everything you see is scoped to the libraries assigned to you (see [admin: users](libraries-and-access.md#users-and-library-assignment)). If the server has multiple libraries, the library selector switches your view (in the top bar on desktop, or at the top of the sidebar drawer on narrow screens). "All libraries" shows everything in your assigned scope.

Track lists show a small album thumbnail beside the title, after the track number. Album detail is the exception because its header already presents that album's cover. Title columns take the space they need while artist, album, and duration keep room; ellipsis keeps the remaining columns visible on long titles (hover for the full text), and durations right-align in IBM Plex Mono. Album detail omits the constant Album column (and the Artist column when the whole album shares one artist). Below 1024px, favorite and rating move out of the row and remain available through the track detail and context actions so artist, album, and duration stay visible. Track and row numbers render unpadded in mono (`1`, `2`, …) rather than zero-padded ledger IDs, and the built-in `#` column owns row numbering (there is no duplicate `Row Index` column). On touch, the inline play overlay stays hidden so the number never collides with a 48px target; right-click (or the `...` button on `/tracks` rows) opens the song context menu, including Add to playlist.

The catalog as cards and as a sortable list:

| Albums | Tracks |
|---|---|
| ![Albums grid](../img/screenshots/dark/albums.jpg) | ![Tracks list](../img/screenshots/dark/tracks.jpg) |

In list view, use **Configure columns** (the gear above the table) to stage show/hide and ordering changes, then choose **Save** to apply them. Cancel, the close button, Escape, and backdrop clicks discard the draft. Song lists offer Favorite, Rating, track/disc numbers, combined titles, genres and credits, dates, audio properties, and other metadata as independent columns. Additional fields start unchecked, artwork is embedded in Title (hidden for album-detail tracks), and saved layouts are remembered across visits.

## Search

The search box in the top bar searches titles, albums, and artists (full-text, prefix matching). Results are grouped (songs, albums, artists) and scoped to your libraries. **Enter** with no highlighted suggestion opens the full results page for the current query. The results page also has its own search field (auto-focused when empty), so search works on phones where the top-bar input is hidden; the top-bar input and the results page stay in sync through `?q=` in the URL. Result-type tabs — **Songs**, **Albums**, **Artists**, **Playlists** — switch the category in one click and show per-category counts (up to 50 results per category on results pages; the top-bar preview dropdown caps at 5 per category). `/search?q=…&type=…` is a real, shareable URL for every query and category.

## Not there yet

- Search covers titles, albums, and artists with full-text prefix matching — it is not a full tag-field or lyrics search engine.
- Browsing and search are always scoped to your assigned libraries; there is no cross-library "everything on disk" view for non-admins.
