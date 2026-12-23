## Development Conventions

> Generic React patterns — see `react-ui-patterns`.
> Generic security practices — see `security-hardening`.
> Generic self-hosting/deployment patterns — see `selfhost-release`.

### Go server (`server/`)

- **Modular monolith**: one package per domain under `server/internal/modules/<name>/` with a small exported surface. Cross-module imports go through the owning module, never its internal files.
- SQL is always parameterized; repositories live in the owning module.
- Server configuration is env-based, loaded and validated once in `internal/config` at boot (fail fast on invalid config).
- Migrations are numbered SQL files in `server/internal/db/migrations/`, one transaction each, ledger-tracked in `schema_migrations`. Never edit a shipped migration — fix forward.
- The native API contract is `server/api/openapi.yaml`; a chi.Walk coverage test fails the build on spec drift, and `server/internal/contractcheck/` fails it when a response schema drops a field the client consumes. Changing a route means changing the spec, then regenerating the web types (`pnpm --filter @sonarly/web contract:gen`).
- **API shape paradigm — server-native on both sides.** The server defines the wire shapes; the client conforms. New or changed endpoints are designed to fit the server's existing conventions (sibling endpoints in the same module: envelopes, the `{error}` contract, 404-not-403, scope checks, transactional writes) — never copied from the retired TypeScript codebase for parity's sake. The retired implementation is a semantics reference only (what an operation does, who may call it, what cascades). When a shape changes, update the client call sites in the same change.
- Go tests live next to the source (`*_test.go`); `go test ./... -count=1` is the bar. Never seed fixed calendar dates against time windows the service computes from `now` — the statistics suite hardcoded August/September 2026 seeds against a rolling 30-day window and started failing exactly 30 days later (v2.3.10). Seed relative to `time.Now()` and derive expected bucket labels (months, days) from the same dates.

### Web client (`web/`)

- Code is organized **feature-first**: each domain lives under `src/features/<name>/`; cross-feature imports go through the feature's public entry points, never deep internal files.
- `tsconfig.json` enables `noUnusedLocals`/`noUnusedParameters` (P11): the compiler is the dead-code guard. Fallout fixes delete genuinely dead code (grep-verified) or underscore-prefix intentionally-unused parameters (`_song`, `_selectedItems`); exported helpers with zero external consumers get un-exported, not left as dead surface.
- Shared UI primitives live only in `web/src/components/ui/kit/` (built on React Aria Components); feature business components live under `web/src/features/<name>/` and are imported from concrete leaf files (no `index.ts` barrels); the app shell is `features/shell/Layout.tsx`. Only files inside `components/ui/kit/` may import `react-aria*` or `lucide-react`.
- **Design-system law:** invoke `interface-design-library` (the `design-system` successor) alongside `sonarly-development` for any UI/component/layout/grid/style change. Compose from the kit inventory in `agents/ui-components.md` (`components/ui/kit/` leaves) and feature reusable components (no ad-hoc clones or raw RAC/native widget clones); follow the governing grid, breakpoint, and card-recipe rules in `docs/developers/design-language.md` ("Governing design system (RosellRamos)"), register any deviation in `.agents/design-overrides.md` in the same pass, and verify with `pnpm --filter @sonarly/web token-drift`, `pnpm test:gates` (cross-context `PUBLIC_LEAVES` allowlist + kit-only foundation imports), 1440/768/390 captures, and `pnpm --filter @sonarly/web test:e2e` when kit components change (CI-gated via `design-bridge-e2e`). `ui-ux-audit` audits live behavior and pairs with `interface-design-library`.
- Domain/entity types live in `web/src/types/` (migrated from the retired `@sonarly/shared` package) and are re-derived from the generated schema where a component exists (`Song`, `Album`, `Artist`, `Playlist`, smart-playlist rule shapes) — the generated type wins on drift. Hand-written types remain only for runtime constants (`SMART_PLAYLIST_FIELDS`, `DUPLICATE_STRATEGY_LABELS`, `AUTO_DJ_EXCLUDE_WINDOWS`) and client-only shapes (`SongWithNames` in `lib/types.ts`, `SongListItem` in the SongTable component); known-partial wire shapes widen to full entities through the mappers in `src/lib/entityMappers.ts`, never `as` casts. Generated API types live in `src/contract/schema.ts` (types-only — runtime HTTP goes through `src/lib/api.ts`, the canonical client).
- Web tests live next to source (`*.test.ts(x)`); page tests render through `web/src/lib/testing.tsx`.

## Server state (react-query)

All server state flows through @tanstack/react-query — no page holds fetched data in `useState`. The hand-rolled `useFetch`/`cacheEpoch` bridge was removed (FF1, 2026-09-26); the SSE handler now only invalidates query prefixes.

- **List hooks** live in `web/src/hooks/useLibraryLists.ts`: `useLibraries`, `useSongsList`, `useAlbumsList`, `useArtistsList`, `useGenresList`, `useYearsList`, `useSearchPreview`, `useSearchResults`. Pages never call `api()` for library lists directly.
- **Key families** — one per domain, so pages share caches and SSE invalidation stays prefix-based:
  - `['songs', 'list', { libraryId?, genre?, composer?, label? }]` → `GET /songs`
  - `['albums', 'list', { … }]` → `GET /albums`
  - `['artists' | 'genres' | 'years', 'list', { libraryId? }]` → `GET /artists|/genres|/years`
  - `['search', 'preview', { q, libraryId }]` → `GET /search?q=…&limit=5` (SearchBox dropdown) and `['search', 'results', { q, type, libraryId }]` → `GET /search?q=…&type=…` (/search page; a matching preview entry seeds it as initialData so Enter never re-downloads the preview)
  - `['songs' | 'albums' | 'artists', 'detail', id, libraryId]` → `GET /songs|/albums|/artists/:id` (entity detail pages and the now-playing overlay's context resolution, via `useEntityDetails.ts`; album/artist details embed their songs — consume them, never fetch `/songs` in parallel)
  - `['playlists']` → `GET /playlists` (`usePlaylists`) and `['playlist', id, shareToken]` → `GET /playlists/:id` (`usePlaylist`, shareToken in the key for guest cache hygiene)
  - `['libraries']` → `GET /libraries` (`useLibraries`) — the sidebar/TopBar selector list. Admin CRUD (`AdminLibraries`) invalidates this exact key after a successful write so the selector updates without a reload; `libraryStore` (zustand persist) keeps **only** the selected `libraryId` — client state, never the list
  - Only **server-relevant** params enter the key; client-side-only filters (e.g. the Tracks page's artist/album/favorites filters, the Year page's year) stay derived state in the page. Filter consumers (TopBar) read the same families as the pages — never define a second key for the same endpoint.
- **Defaults**: `staleTime` 30s on lists, playlist details, the `['playlists']` list (`usePlaylists`), and `['me', 'preferences']` (`usePreferences`) — remounts within the window serve the cache instead of refetching; `placeholderData: keepPreviousData` — filter/scope changes swap the key and keep the previous list visible until the new one lands (no spinner flash). Initial loads still show the `LibraryView`/`PageState` loading state.
- **Edits**: favorite/rate actions patch the cached item in place via the hooks' `patchItem` (lists) / `patchDetail` (details); structural edits (tag saves, deletes, cover art, uploads completing) go through `useLibraryMutation` (`web/src/hooks/useLibraryMutation.ts`) or its exported `invalidateLibraryEntity` helper, which apply one shared invalidation map in `onSettled` — `song → songs/search/albums/artists`, `album → albums/search`, `artist → artists/search`, `playlist → playlists/playlist` — and surface errors via `notify(err.message, 'error')`. Extend the map rather than hand-picking prefixes at new call sites (the playlist favorite/rate call sites predate the map and invalidate `['playlists']` + `['playlist', id]` directly — favorites are per-user junction rows any signed-in user may set, per the server's interactions module).
- **SSE contract**: `useServerEvents` invalidates `songs`, `albums`, `artists`, `genres`, `years`, `playlists`, `playlist`, `search`, `lyrics` on `library:changed` AND on EventSource reconnect — the server buffers nothing, so reconnect-refetch is the designed recovery for lost notifications. New key families must start with one of these prefixes or extend the list. The `['libraries']` family is the exception: it is refreshed through the `sonarly:library-changed` DOM bridge instead — `useLibraries` (its only consumer family) installs that listener itself and invalidates its exact key, so SSE events, reconnects, and admin CRUD all reach the selector through one path.
- **Auth switches**: `queryClient.clear()` runs on `sonarly:unauthorized` and on login success — per-user data (starred flags, ratings, preferences) must never bleed across accounts on a shared browser profile.
- Page tests render through `web/src/lib/testing.tsx` (`renderWithQueryClient`, retries off, fresh client per render).

## Navigation & scroll (web/)

- **Scroll restoration** lives in `web/src/hooks/useScrollRestoration.ts`, wired once in `Layout` on the `<main>` scroll container. It remembers the offset per route and restores it on popstate-direction navigations; pushes reset to the top; replaces leave the offset alone. Direction comes from the History API surface (`popstate` / wouter's patched-`history` `pushState`/`replaceState` window events), never from wouter params. New scroll containers must not reimplement this.
- **The now-playing overlay is the one push that restores**: `PlayerBar` (open) and `NowPlayingRoute` (close → returnPath) set the store's one-shot `suppressNextReset` flag so the underlying page gets its scroll position back. Consume-and-reset semantics — never read the flag without clearing it.
- **Underlay pages** (Playlist/Album/Genre/Composer/Label details mounted under `/now-playing/:context/:contextId/:songId`) receive their entity id through the optional `underlay: UnderlayParams` prop — wouter params don't reach them there. `fetchEnabled: false` means the player store covers the URL: the page must not fetch (zero-request refresh) and renders its loading state instead of a not-found; guests always fetch. Detail hooks accept an `enabled` argument for this.
- **URL ↔ playback is single-writer per transition** (`NowPlayingRoute`, regression: React error #185 in v2.3.10): the play-start effect owns URL-target *changes* (deep link, back/forward → reposition once, keyed on `context|contextId|songId` in `handledTargetRef`), and the URL-sync effect owns *playback drift* (track end, skip, error-advance → rewrite the URL to the new current song). Never let both react to the same change — two effects re-asserting state against each other with stale closures oscillates until React aborts the tree with "Maximum update depth exceeded". When adding a third actor to this route (or a similar bidirectional sync elsewhere), decide per event which effect owns it.

### Gate economics (all stacks)

Scoped gates by default; the full suite is the blocking gate at exactly three
moments — pre-landing, after a rebase onto a moved main, and when the change
touches a shared surface (the OpenAPI contract, generated web types, db
migrations, cross-module APIs). Per-task loop: `go test ./<touched-pkg>/...
-count=1` / `pnpm --filter @sonarly/web test -- <files>` — the files covering
the change; red-green rides those. Full suite once at the blocking point.

Host memory discipline: one suite at a time — never parallel full gates (two
concurrent gates OOM the dev host); sequential dispatches whose gates overlap;
cap workers under pressure (`go test -p 2`, vitest `--maxWorkers=2`); a red
that vanishes on an unloaded re-run is a load symptom — root-cause before
retrying.
