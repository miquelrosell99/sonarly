# CLI reference

The server binary (`sonarly`, shipped at `/app/sonarly` inside the all-in-one container) has **one CLI subcommand**: `tag-genres`. All server runtime configuration uses environment variables (see [configuration.md](configuration.md)), not command-line flags — running the binary without `tag-genres` starts the server.

Related: bulk genre editing from the web UI is described under [administration](features/administration.md); the tag write path is in [adding music](features/adding-music.md) and [the philosophy of explicit file writes](philosophy.md#the-server-indexes-never-appropriates).

## `sonarly tag-genres`

Bulk-backfills genres for **active genreless catalog songs** (`genre` empty or NULL) from an operator-curated JSON mapping. Unlike ordinary scans (which are read-only toward files), `tag-genres -apply` **writes tags into audio files on disk** via the Mutagen-backed tag writer and persists them through `library.PersistSong`.

### Usage

Inside the running container (the binary is at `/app/sonarly`, not on `PATH`). Run `exec` with `--user sonarly` so SQLite journal/WAL files and tag writes stay owned by the runtime user rather than root, and copy the mapping JSON to a path **inside the container** first:

```bash
docker cp genres.json sonarly:/tmp/genres.json

# Dry run (default — reads DB and prints the plan, writes nothing):
docker compose exec --user sonarly sonarly /app/sonarly tag-genres -db /data/db/sonarly.db -map /tmp/genres.json

# Apply (writes genre tags into files and persists to SQLite):
docker compose exec --user sonarly sonarly /app/sonarly tag-genres -db /data/db/sonarly.db -map /tmp/genres.json -apply
```

Prefer running `-apply` with the server stopped (or a maintenance window) so the CLI's DB connection and the running server are not writing concurrently; back up first (see below).

(If you run the binary on a host outside Docker, use the host path to the SQLite database and mount/mirror the file paths recorded in `file_path`, since targets are written using the `file_path` stored in the DB.)

### Flags

| Flag | Required | Default | What it does |
|---|---|---|---|
| `-db` | yes | none | Path to the SQLite database file. The command opens it and runs pending embedded migrations (`db.Migrate`) before building the plan. Omitting it fails with `both -db and -map are required`. |
| `-map` | yes | none | Path to the JSON mapping file. Omitting it fails with the same error. |
| `-apply` | no | `false` (dry-run) | Write genre tags to files and persist to the database. Without it, only prints the resolved plan and exits 0. |

### Mapping JSON format

```json
{
  "artists": { "Some Artist": "Jazz" },
  "albums": { "Some Album Title": "Soundtrack" }
}
```

- Keys in both maps are trimmed and lowercased when loaded, so lookups are **case-insensitive**. Empty keys after trimming are dropped.
- Resolution cascade per genreless song (first match wins):
  1. Song's artist name against `artists`.
  2. Album's artist name (`album.artist_name`) against the **same `artists` map** (source label `albumArtist` in the plan output).
  3. Album title against `albums` (source label `album`).

### Output and exit status

- Prints one tab-separated line per planned target: `<genre>\t<source>\t<artist> — <title>`.
- Prints a summary `<N> songs resolved, <M> unresolved`; when `M > 0`, lists `uncovered artists:` (sorted unique artist names) so you can extend the mapping.
- Without `-apply`: prints `dry-run: re-run with -apply to write` when there are targets and exits 0. Unresolved songs do not cause a non-zero exit.
- With `-apply`: skips songs whose format has no tag writer (`no tag writer for file`) as failures, writes genre via Mutagen otherwise, and re-reads/persists each written file. Prints `applied: <W> written, <F> failed` and exits **non-zero** if `F > 0` (per-file errors go to stderr). Songs with no tag writer are never touched.

### Operational notes

- Back up `sonarly.db` and your music folder before `-apply` — it modifies audio files in place (see [deployment backup and rollback](developers/deployment.md#backup-and-rollback)).
- Run from the container image (or a host with `python3` + `mutagen` installed) because tag writing shells out to Mutagen.
- Only songs currently lacking a genre are selected — the command never overwrites an existing non-empty genre.
