# Sonarly's Philosophy

Sonarly is built around a few stubborn ideas about how a personal music server should behave. Everything in the product traces back to these principles.

## Your music stays on your disk, in your folder structure

Sonarly is **filesystem-authoritative**: the folders and files you already have are the library. There is no import step that copies your music into a hidden, app-managed store, and no proprietary database you need to keep your collection.

- The server indexes what is on disk; it does not appropriate it. Point `SONARLY_LIBRARY_PATH` at your existing music folder and that folder *is* the library.
- If you stop using Sonarly tomorrow, you have lost nothing: your files are exactly where you left them.
- Where to see it: the library is a plain bind mount (`/media/music` in the container); the admin panel shows and manages library *folders*, not blobs.

## The server indexes, never appropriates

The database is a cache of what is on disk, built to make browsing and searching fast. It can always be rebuilt from the files, and the code is written that way on purpose.

- Scanning, watching, and rescanning reconcile the catalog against the filesystem; nothing about the catalog is sacred.
- Files removed from disk disappear from the catalog on the next scan — and only from the catalog.
- Where to see it: [Architecture runbook](developers/architecture.md) (the scanner reconciles filesystem ↔ DB) and [Database schema](developers/db-schema.md) (SQLite holds metadata, not audio).

## Scans are read-only toward your files

A scan will never modify your audio files. Not to fix tags, not to embed cover art, not to "normalize" anything. The scanner deliberately avoids writing to your files because silent mutation is how music libraries get damaged.

- File tag writes are explicit actions you invoke: the tag editor in the UI (via the Mutagen-backed writer) or the operator CLI `sonarly tag-genres -apply` — never the scanner.
- Organizing/renaming files is equally explicit: it runs only from the ingest pipeline or the organize tool, never as a side effect of playback or scanning.
- Where to see it: [Library scanning](features/adding-music.md#library-scanning) and [Ingest review and runs](features/administration.md#ingest-review-and-runs).

## Library-first browsing

Your collection is browsed the way music collectors think: by album, artist, genre, year, label, composer — and by the shape of the folders you keep. Search and statistics sit on top of that catalog instead of replacing it.

- The home page surfaces your library back at you (recently added, featured albums); the catalog pages are the primary navigation, not an afterthought behind playlists.
- Multiple libraries are real boundaries: a user's home, search, and streams only ever touch the libraries they are assigned.
- Where to see it: [Browsing](features/browsing-and-search.md#browsing) and [Users and library assignment](features/libraries-and-access.md#users-and-library-assignment).

## OpenSubsonic is a compatibility promise

Your music should play in the client you like, not just in our web UI. Sonarly implements the OpenSubsonic REST API at `/rest`, which means any Subsonic-compatible client — Feishin, Symphonium, Ultrasonic, DSub, and others — can talk to it.

- This is a contract, maintained deliberately: response envelopes, auth behavior, and per-endpoint quirks are pinned so clients keep working.
- Where to see it: [Subsonic clients](features/subsonic-clients.md#subsonic-clients) and [api.md](api.md).

## Boring tech, operated simply

One container, one process, one database file. No external database server, no message broker, no cluster, no plugin zoo.

- The server is a single Go binary with an embedded SQLite database; upgrades are "pull the new image, restart".
- Backups are copying a folder: the SQLite file plus your music. Restoring is copying it back.
- Where to see it: [Getting started](getting-started.md), [Deployment runbook](developers/deployment.md), and [SQLite FAQ](troubleshooting.md#why-sqlite).

## Per-user libraries with real boundaries

Sonarly supports multiple people on one server, and library assignment is a security boundary, not a display filter.

- Every catalog query, search result, stream, and download is scoped to the libraries a user is assigned; admins bypass, everyone else is contained.
- Each user's favorites, ratings, play counts, history, and playlists are their own, keyed by user everywhere.
- Where to see it: [Users and library assignment](features/libraries-and-access.md#users-and-library-assignment) and [Database schema](developers/db-schema.md).
