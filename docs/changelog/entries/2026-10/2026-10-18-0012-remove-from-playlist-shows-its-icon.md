### v3.1.10 — Fixed

- **"Remove from playlist" shows its icon**: `mdi-playlist-remove` is now part of the generated MDI sprite (the build only embeds a curated subset; the icon was referenced but missing, rendering a blank space).
- **No file-delete entry in playlist track lists**: the row context menu of a playlist no longer offers "Delete tracks" to admins — rows are playlist membership, and the destructive membership action is "Remove from playlist"; the old entry deleted the audio files themselves.
