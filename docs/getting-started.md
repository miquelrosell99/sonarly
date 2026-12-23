# Getting started with Sonarly

Run Sonarly as one Docker container, create the admin account in the first-boot wizard, and point it at a folder of music. For configuration variables see [configuration.md](configuration.md), for upgrades and backups see [deployment](developers/deployment.md), and for what to do after first login see [adding music](features/adding-music.md).

## Requirements

- Docker Engine 20.10+ with the Compose plugin
- A host folder for your music library (existing collection or an empty folder to start)
- ~200 MB free for the image plus a data folder for the database

## Quick start

The fastest path is the compose example:

```bash
# 1. Get the files
git clone https://github.com/miquelrosell99/sonarly.git
cd sonarly

# 2. Configure
cp .env.example .env
# Edit .env: set SESSION_SECRET (openssl rand -hex 32) and MUSIC_LIBRARY_PATH
cp docker/compose.yaml.example compose.yaml

# 3. Run
docker compose up -d
```

Then open `http://localhost:4533` (change the host port with `SONARLY_PORT`). Verify the server and database are up:

```bash
curl -fsS http://localhost:4533/healthz   # expected: {"status":"ok"}
curl -fsS http://localhost:4533/ready     # expected: {"status":"ready"}
```

Plain `docker compose up -d` pulls the published `ghcr.io/miquelrosell99/sonarly:latest` image (the `build:` block in the compose example is only used when building). To build the current checkout instead, run:

```bash
docker compose up -d --build
```

Or build manually with the repo root as context and point `image:` at the tag you build:

```bash
docker build -f docker/Dockerfile \
  --build-arg SONARLY_VERSION=$(git describe --tags --always) \
  -t sonarly:local .
# then set `image: sonarly:local` in compose.yaml (and remove or leave its build block unused)
docker compose up -d
```

### docker run (no compose)

If you prefer a plain container:

```bash
mkdir -p ./config/sonarly/data ./config/sonarly/ingest
docker run -d --name sonarly \
  -p 4533:3000 \
  -e SESSION_SECRET=$(openssl rand -hex 32) \
  -v "$PWD/config/sonarly/data:/data/db" \
  -v /absolute/path/to/music:/media/music \
  -v "$PWD/config/sonarly/ingest:/data/ingest" \
  --restart unless-stopped \
  ghcr.io/miquelrosell99/sonarly:latest
```

`-v` bind-mount sources must be **absolute paths** (relative `./...` strings are treated by Docker as named volumes). The image already defaults `SONARLY_LIBRARY_PATH=/media/music`, `SONARLY_DB_PATH=/data/db/sonarly.db`, `SONARLY_DATA_DIR=/data/db`, and `SONARLY_INGEST_PATH=/data/ingest`. Automatic per-user private libraries are **off** in this bare `docker run` command because the image leaves `SONARLY_USER_LIBRARIES_PATH` unset — the compose example enables them by mounting `/media/users` and setting `SONARLY_USER_LIBRARIES_PATH=/media/users`. Add `-e SONARLY_USER_LIBRARIES_PATH=/media/users -v /absolute/host/users:/media/users` to opt in.

## First-boot setup wizard

On first visit the app redirects to `/setup`:

![The first-boot setup wizard](img/screenshots/dark/setup-wizard.jpg)

1. Choose the admin username and password. This is the first user account; more users are added later from the admin panel.
2. Log in. The default library from `SONARLY_LIBRARY_PATH` is seeded at server boot and the initial scan is queued at startup (coalesced with any scan left pending from a previous run).
3. Music appearing in the UI means the library path is mounted correctly; if the library is empty, check the mount (see [troubleshooting.md](troubleshooting.md)).

The setup wizard only appears while the server has zero users. After that, `/setup` is closed.

### Settings after first sign-in

- (Optional) Open Settings (Profile / Appearance / Library / Playback / Sidebar) to adjust the theme, accent color, default views, and player defaults.

Settings changes are staged: pick what you want on each tab, then confirm with **Save changes** in the title bar (or press Ctrl/Cmd+S). Nothing is sent to the server until you save, and a failed save keeps your edits so you can retry. The same save bar applies to the admin panel's media settings.

## Where data lives

| Path in container | What lives there |
|---|---|
| `/data/db` (`SONARLY_DATA_DIR`) | The SQLite database (`sonarly.db`) plus server-owned state: avatars, artist images, upload staging |
| `/media/music` (`SONARLY_LIBRARY_PATH`) | Your music library — bind-mounted from the host, never copied |
| `/data/ingest` (`SONARLY_INGEST_PATH`) | Drop folder for ingest (per-library subfolders inside) |
| `/media/users` (`SONARLY_USER_LIBRARIES_PATH`, compose default) | Auto-created per-user private libraries (`<user-uuid>` folders); absent if you disable the feature |

Back up the whole `/data/db` folder (the database plus non-rebuildable state such as avatars under `/data/db/avatars/` and server-owned files) and, as always, your music folder itself. The catalog and search index are rebuilt by a scan.

Permissions: the container runs as a non-root user whose UID/GID follow the `PUID`/`PGID` variables (default `1000:1000`). The entrypoint creates `/data/db` and `/data/ingest` and makes them writable; the library mount only needs read access unless you use tag editing or organize (then it needs write access for the same UID/GID). See [deployment.md](developers/deployment.md#permissions-puidpgid) for details.

## Run without Docker (from source)

Yes. Build the web client, then run the Go server pointing `SONARLY_WEB_DIST` at it (or omit `SONARLY_WEB_DIST` / point it at a missing folder for API-only mode). The bare binary defaults to `:8080`, so set `SONARLY_ADDR` explicitly for port 3000:

```bash
pnpm install
pnpm --filter @sonarly/web build

cd server
SESSION_SECRET=$(openssl rand -hex 32) \
SONARLY_ADDR=:3000 \
SONARLY_LIBRARY_PATH=/path/to/music \
SONARLY_DB_PATH="$PWD/data/sonarly.db" \
SONARLY_DATA_DIR="$PWD/data" \
SONARLY_WEB_DIST=../web/dist \
go run ./cmd/sonarly
```

The server opens (and migrates) SQLite on boot; without `SONARLY_DB_PATH`/`SONARLY_DATA_DIR` overrides they default to `./data/sonarly.db` and `./data` relative to the working directory. ffmpeg is needed for transcoding and python3 + Mutagen for tag writes. See the [development runbook](developers/development.md).

## What to read next

- [Configuration](configuration.md) — every environment variable
- [Documentation index](README.md#features) — feature guides for adding music, browsing, playlists, smart playlists, libraries, and clients
- [Deployment runbook](developers/deployment.md) — upgrades, backup and rollback, health checks
