# The web interface

How the web app is laid out, themed, operated by keyboard, and kept fast on large libraries. What the pages themselves do is covered in [browsing and search](browsing-and-search.md) and [the player](player.md); token definitions and visual principles live in the [design language runbook](../developers/design-language.md).

## Layout model

The app is a full-height shell with four regions:

- **Sidebar (left).** Navigation links (Home, Albums, Tracks, Album Artists, Artists, Genres, and Years enabled by default; Composers and Labels can be enabled in Settings → Sidebar), and your playlists (right-click or long-press a playlist for play/shuffle/edit/share/delete). On narrow screens (`<768px`) the sidebar becomes a drawer opened from the top bar's menu button, and carries the library selector at the top of the drawer.
- **Top bar.** Menu toggle, Sonarly logo/wordmark link, the library selector on desktop (`md` and up), centered search box (a search icon button links to `/search` below `640px`), an optional dismissible sponsor heart button, the players/devices dropdown, and the account menu (Statistics, Upload when you can upload to at least one library, Settings, Admin for admins, Log out).
- **Main area.** The scrollable content region. Every page renders here; a "skip to content" link is the first focus stop. Hub routes and detail pages carry distinct document titles for browser tabs, history, and screen-reader orientation.
- **Player bar (bottom, persistent).** Full-width progress scrubber, album thumbnail, centered transport (previous, play/pause, next, shuffle, repeat), and volume plus track actions on the right. On compact screens the controls stack and wrap with a content-driven height so enlarged text remains readable. Expanding the bar opens the Now Playing overlay — a large hero with the cover, favorite/rating controls, and Queue / Lyrics tabs.

## Design language in practice

- **Modes.** Light (archival paper), dark (Archive Ink), and OLED themes (Settings → Appearance). OLED keeps a pure-black ground with warm-tinted surfaces. The default accent is Echo Copper, the Signal Archive brand signal; five curated accents are available.
- **Ambient color.** The player chrome tints itself from a muted dominant color sampled from the current album art — a gradient line above the player bar and a soft background wash. It is subtle by design; it never competes with the artwork.
- **Typography.** Bricolage Grotesque for display and UI text (page titles, the player track title, labels, buttons), IBM Plex Mono for durations, counters, timestamps, and catalogue metadata.
- **Surfaces.** Rounded cards with soft shadows for artwork; muted text for navigation; a thin accent indicator on the active sidebar item. Components use the design tokens (`--md-sys-color-background`, `--md-sys-color-surface`, `--md-sys-color-primary`, …), not raw colors.

| Home (dark) | Now Playing (dark) |
|---|---|
| ![Home in dark mode](../img/screenshots/dark/home.jpg) | ![Now Playing in dark mode](../img/screenshots/dark/now-playing.jpg) |

Light-mode variants: [light screenshots directory](../img/screenshots/light/).

## Keyboard access

- **Media keys.** The player integrates with the browser Media Session API: play, pause, previous/next track, seek, and ±10 s skip work from OS media keys, headphones, and lock-screen controls.
- **Menus and dialogs.** Context menus and dropdowns are fully keyboard-operable: arrow keys move, Enter selects, Escape closes, and focus returns to the invoking element when the menu closes. Modals trap focus (Tab cycles inside the dialog) and close on Escape.
- **Ratings and tabs.** Star ratings respond to arrow keys; tab strips move with Left/Right.
- **Focus visibility.** Interactive controls show a visible accent focus ring; the global stylesheet enforces `color-scheme` per theme so native controls match.
- **Reduced motion.** A global `prefers-reduced-motion` dampener zeroes transitions and animations; JS-driven animations check the media query themselves.

## States

- **Loading.** Lazy routes render content-shaped skeletons after a 300ms delay; list queries use a delayed spinner and status message. Fast loads do not flash either treatment, and failed requests end in a retryable error state.
- **Empty.** Empty states say what is missing and offer the next action — e.g. a "Clear filters" button on a filtered-to-nothing list, or an upload pointer on an empty library. Copy is sentence case and plain.
- **Errors.** Errors say what happened and what to do: page-level errors render through the same state component with a retry action, and a full "Could not reach the server" screen offers Try again. If the session expires, the app bounces you to login.
- **Job feedback.** Background work (scans, ingest, organize) reports through the events feed, so long-running admin operations show progress without blocking navigation.

## Performance behaviors

- **Virtualized lists.** Long track lists and grids render through windowed virtual lists/grids — only the visible rows are in the DOM, so a 10,000-track library scrolls at the same cost as a 100-track one.
- **Code-split routes.** Every route is lazy-loaded: first paint downloads only the app shell and the current page, and per-route chunks cache independently.
- **Image discipline.** Cover art is requested at display size, and heavy panels (waveforms, lyrics editing) load on demand.

## Not there yet

- Accent selection is one of the five curated accents (Echo Copper default, green, purple, blue, monochrome) — custom hex/palette accent editors are not built.
