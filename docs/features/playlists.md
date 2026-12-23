# Playlists and sharing

Manual playlists, smart rule lists, and how playlists are shared with users, the whole server, or guests by link. The full rule grammar is in [smart playlists](smart-playlists.md), and queue playback is covered by [the player](player.md).

## Playlists

- **Static playlists** are manual track lists: create from the sidebar or save the current queue.
- **Smart playlists** are rules that resolve to tracks at request time — the list updates as the library changes. Rules cover library facts (title, album, artist, genre, release type, year, duration, bit depth) and your personal data (loved, rating, play count, last played), with sorts, limits, and randomization. See [smart-playlists.md](smart-playlists.md) for the rule model.
- **Resolve modes** matter for shared smart playlists: *Shared track list* resolves your rules against your data (every viewer gets the same list); *Live query* re-resolves against each viewer's own data.
- **Sharing.** A playlist can be private, shared with specific users (view or edit role), public to all users on the server, or shared by link. Share links carry a token and open a guest view — cover grid, track list, and playback — without an account. See [smart-playlists.md](smart-playlists.md#resolve-modes) and [api.md](../api.md).

![The Playlists page](../img/screenshots/dark/playlists.jpg)

- **Empty playlists** disable **Play** and show `This playlist is empty` with a **Browse tracks** button to add songs. **Playlist type** uses a `primary-container` selected segment (Standard or Smart), and Create validates the name inline instead of a muddy disabled accent button.

## Not there yet

- Guest share-token links grant access only to the shared playlist's tracks — not to other library content or account features.
