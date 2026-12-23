# Libraries, users, and access boundaries

Multi-folder libraries, who can see which folders, and optional automatic per-user private libraries. Day-to-day ingest into those folders is covered by [adding music](adding-music.md), library admin settings by [administration](administration.md), and how external apps respect the same boundary by [Subsonic clients](subsonic-clients.md).

## Users and library assignment

Admins create and manage accounts. Each user is assigned one or more libraries, and assignment is a real boundary: every browse, search, stream, and download is limited to the assigned libraries. When user libraries are not enabled, assign at least one library or the user sees nothing. Admins bypass library assignment and see all libraries.

In **Add User** and **Edit User** dialogs, **Personal library quota (GB)** caps how much music a non-admin user can upload into their personal library. `0` or blank (the default) disables the quota; setting a positive GB value shows a muted estimate next to the input (`≈ N songs at 320 kbps MP3`, assuming ~4 minutes per track = 9.6 MB per song and 1 GB = 10⁹ bytes). The user table also shows a **Library quota** column. Quotas apply to non-admin uploads, not admin uploads.

## Per-user private libraries

Set `SONARLY_USER_LIBRARIES_PATH` to a dedicated bind-mounted folder to give every non-admin user an automatic personal library. The container binary leaves it unset (disabled); `docker/compose.yaml.example` enables it by default with container path `/media/users` and host bind source `USER_LIBRARIES_PATH` (default `./config/sonarly/user-libraries`):

- Sonarly creates `<root>/<user-uuid>` on disk and registers it under the display name `<username>'s Library` (shown with a lock icon in the library selector; UUID folder names survive username changes). It is granted only to that user — visible to them and to admins in browsing, search, streams, and Subsonic `getMusicFolders`.
- Folders, library rows, and the owner's access grant are **auto-healed** at startup, on user creation (admin create and public signup), and every 10 minutes. Custom display names and extra admin-granted shares are left alone. Sonarly never creates a missing top-level root (a missing mount must not be masked on the container filesystem) and refuses to start if that root overlaps another library root.
- User libraries never become the default library (`is_default` is locked off and their paths are locked in the admin UI). Owners can browse, search, favorite, playlist, and stream their private library immediately; tag edits and manual scan triggers remain admin operations. Owners can add private tracks to playlists, including shared playlists — sharing a playlist shares its tracks with recipients.
- **Self-uploads:** owners open **User menu → Upload** to upload music into their personal library from the web UI (the dialog targets only uploadable libraries and defaults to the currently active library when the user can upload there, otherwise falling back to their personal library). Uploads run through the same chunked upload → ingest → organize pipeline as admin uploads, landing inside the user's UUID folder. Only **MP3, FLAC, OGG, and M4A** audio files are accepted (non-music files and hidden folders are rejected in the dialog and on the server); duplicate handling uses the selected strategy. Files missing required tags (title/artist/album) follow normal ingest review rules. If an admin set a library quota, exceeding it fails the upload with `storage quota exceeded`. Owners cannot upload into shared libraries just because they can listen to them — only libraries they own.
- Deleting a user **keeps the folder and audio files on disk**, removes their access, and detaches `owner_user_id` (the library becomes an unassigned regular library an admin can reassign or delete). A newly created user later gets a **new UUID folder**; files are never moved or deleted automatically. To stop auto-provisioning, clear `SONARLY_USER_LIBRARIES_PATH` (in compose, set `- SONARLY_USER_LIBRARIES_PATH=` directly in `compose.yaml` `environment:`, since an empty `.env` value falls back to `/media/users`) — while the feature is enabled, deleting a user's managed library row in the admin UI only resets it (auto-heal recreates it on the next pass).

## Libraries

The default library is seeded from `SONARLY_LIBRARY_PATH` on first boot. Additional libraries are folders added in the admin panel (mount more host folders under `/media/...` and register them); each has its own organize pattern and its own ingest subfolder.

![Admin — libraries](../img/screenshots/dark/admin-libraries.jpg)

## Not there yet

- Regular users cannot assign libraries to themselves — assignment is an admin action (or automatic provisioning via `SONARLY_USER_LIBRARIES_PATH`).
- Owners of per-user private libraries can self-upload into their own library, browse, favorite, and play its tracks, but tag edits and manual scan triggers for them remain admin operations.
