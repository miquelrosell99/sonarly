# Administration tools

The `/admin` console for media settings, ingest review, library-wide organize, duplicate policy, and background tasks. Account, library, and per-user private-library rules live in [libraries and access](libraries-and-access.md); ingest rules themselves are in [adding music](adding-music.md).

## Admin

Admin pages live under `/admin` (Status, Libraries, Media, Users, System tasks, Genres).


## Settings (media)

Retention for the review folder, artist-image sync, and the organize pattern.

## Ingest review and runs

The ingest-runs dashboard lists every processed file (imported, skipped, needs review, failed) so you can see exactly what happened to a dropped file.

## Organize

The organize tool renames the whole library (or a selection) into the configured pattern, with a preview before anything moves.

## Duplicate strategies on upload/ingest

When an incoming file matches one already in the library (same title + album + artist), the chosen strategy decides: skip, replace the file, replace metadata, or aggregate (keep the file and merge metadata). The default keeps the existing file and replaces its metadata; per-upload overrides are available in the upload dialog.

## Missing files and system tasks

The dashboard surfaces files that vanished from disk, and System tasks lists the background jobs (scans, ingest sweeps, artist-image sync, review cleanup) with history; most can be run on demand.

## Not there yet

- There is no built-in backup/restore export button in the admin UI — backups are file-level snapshots of the data folder (see [deployment](../developers/deployment.md#backup-and-rollback)).
- Bulk `sonarly tag-genres` backfill is an operator CLI task run on the host/container, not an admin-page button (see [cli.md](../cli.md)).
