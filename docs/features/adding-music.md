# Adding music and keeping it in sync

How files get into your Sonarly library and how disk stays in sync with the catalog. The library folder itself is assigned in [libraries and access](libraries-and-access.md), and bulk file moves and duplicate rules live in [administration](administration.md).

## Adding music

There are three ways to get files into the library:

- **Drop files directly into the library folder.** Copy music into the library folder on disk (the host path mounted at `/media/music`). The watcher or the next scan picks it up. Nothing is copied or converted; the file stays where you put it.
- **Drop files into the ingest folder.** Copy files into the per-library subfolder of the ingest folder (`<SONARLY_INGEST_PATH>/<libraryId>/`). The periodic ingest sweep validates, organizes (renames into the library's organize pattern), and imports them. This is the way to add music when you want Sonarly to tidy the folder layout for you.
- **Upload from the browser.** Upload lives in the user menu (between Statistics and Settings). Uploads are chunked, land in the ingest pipeline of the selected library, and go through the same validation and duplicate handling as ingest.

**The review quarantine.** Files that fail validation during ingest (unparseable or missing required tags — title, artist, album) are not imported and not deleted: they are moved to a `review/` folder at the top of the library's folder. Fix the tags there and drop them back into ingest, or delete them. Review files are kept for a retention period (default 30 days, configurable; see [configuration.md](../configuration.md)) and then swept automatically.

## Library scanning

The catalog is kept in sync with disk three ways, all read-only toward your files:

- **Watcher:** a filesystem poll (every `SONARLY_WATCH_POLL_INTERVAL` seconds, default 5) detects changes and queues a coalesced resync. Polling (rather than OS file notifications) means it also works on network drives.
- **Periodic scan:** a full reconciliation runs every `SONARLY_SCAN_INTERVAL_MINUTES` (default 60).
- **Manual trigger:** admins can trigger a scan from the admin dashboard (System tasks → run, or `POST /api/scans`).

Scanning never edits your files. Files that disappear from disk are marked inactive (they leave search and browsing) rather than deleted; play history and user data are kept.

```mermaid
flowchart TD
  L["Library folder on disk"] --> W["Polling watcher (default 5 s)"]
  L --> P["Periodic full scan (default 60 min)"]
  M["Admin manual scan"] --> SC["Scanner (read-only toward audio files)"]
  W --> SC
  P --> SC
  D["Ingest drop folder or browser upload"] --> V{"Validation and duplicate strategy"}
  V -->|"valid"| ORG["Organize into library pattern"] --> SC
  V -->|"invalid or missing title/artist/album"| R["review/ quarantine (30-day retention default)"]
  SC --> DB[("SQLite catalog and FTS index")]
```

## Not there yet

- Scans never write tags, re-encode audio, or move files on their own — those happen only through the explicit tag editor, ingest organize step, or organize tool.
- Files that fail ingest validation are quarantined to `review/` rather than auto-repaired; Sonarly does not fix broken tags for you.
