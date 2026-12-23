# Sonarly full UI/UX audit

- **Date:** 2026-12-11
- **Audited revision:** `fe1ea45` on `main`
- **Stack:** React 18, Vite, TypeScript, Tailwind, Radix/shadcn primitives, Go server, Chromium/Playwright
- **Method:** live probes against the current checkout in a disposable Docker instance; first-run and empty-state sweep before seeding, then a 14-album/103-track fixture with composers, labels, long titles, playlists, and listening history. DOM/accessibility inspections and code citations supplement the captures.
- **Visual matrix:** 1440×900, 768×1024, and 390×844; dark, light, and OLED; touch emulation on phone; 200% root text-size pass; reduced-motion and Spanish-browser-locale passes.
- **Artifacts:** `captures/`, `fixed-captures/`, `recon-results.json`, `populated-results.json`, `interaction-results.json`, `targeted-results.json`, `final-probes.json`, `error-final.json`, `final-column-results.json`, and `design-system-machine.md` beside this report.

## Headline

Sonarly is visually cohesive, responsive at normal text size, and strong in its core playback and playlist flows. The audit found **8 Warnings** (functional, accessibility, or responsive defects) and **4 Notes** (navigation and feedback polish). The dominant problems are focus management, accessible naming/semantics, undersized raw-control targets, and 200% text behavior—not the design language. Token drift, contrast, theme parity, reduced motion, image alt coverage, general page overflow, and the create/share/guest/revoke/delete playlist journey all passed.

Severity follows the audit skill: **Warning** means broken, misleading, blocking, or inaccessible; **Note** means polish or consistency.

## Prioritized action plan and findings

Each item includes the user-facing justification and an acceptance check. W1–W8 are the implementation slice. N9–N12 are recommended follow-up polish unless explicitly marked as implemented in the eventual ship summary.

### W1 — Preserve form focus and restore it correctly when dialogs close

- **Evidence:** `captures/interaction-create-playlist-modal--1440--dark.png`; `interaction-results.json` (`create-share-delete-playlist`); `web/src/components/ui/Modal.tsx:51-64`; `web/src/features/playlists/components/CreatePlaylistModal.tsx:160-170`.
- **Observed:** Create playlist declares an autofocus Name field, but the shared modal moves focus to its first control—the Close button. After Escape, focus lands on `<body>` instead of returning to Create.
- **Justification:** Keyboard and screen-reader users start every affected form at the wrong control and lose their place on close. This is a shared primitive, so the impact extends beyond playlists.
- **Fix shape:** Capture the invoker before autofocus runs, honor an existing focused element inside the dialog, then restore the invoker on unmount. Keep the existing trap, scroll lock, nested-modal behavior, and accessible title.
- **Acceptance:** Name receives initial focus; repeated Tab stays inside; Escape returns focus to Create; existing non-autofocus dialogs keep their current initial-focus behavior.

### W2 — Make context-menu focus restoration work on non-focusable card wrappers

- **Evidence:** `captures/interaction-album-context-menu--1440--dark.png`; `interaction-results.json` (`album-context-menu-keyboard`); `web/src/features/entities/ItemContextMenu.tsx:79-92,191-202,251-349`.
- **Observed:** Arrow navigation works, but Escape after right-clicking an album leaves focus on `<body>`. The code calls `.focus()` on a wrapper that is not focusable.
- **Justification:** Losing the invocation point forces keyboard users to restart navigation and makes the menu behavior inconsistent with its keyboard-open path.
- **Fix shape:** Give non-naturally-focusable context targets programmatic focus (`tabIndex=-1`) without removing links/buttons from normal tab order; restore that target on Escape, Tab, and item completion.
- **Acceptance:** Right-click → Escape and Shift+F10 → Escape both return to the album target; ordinary links remain normal Tab stops.

### W3 — Give the mobile account trigger a meaningful accessible name

- **Evidence:** `interaction-results.json` (`mobile-navigation-and-touch`: ARIA snapshot `- button "AA"`); `captures/interaction-mobile-albums-touch--390--dark.png`; `web/src/features/shell/TopBar.tsx:124-146`.
- **Observed:** At phone width the visible name and chevron are hidden, so the account button is announced only by the avatar initials “AA.”
- **Justification:** “AA” does not explain the action or destination, making Statistics, Upload, Settings, Admin, and Logout difficult to discover with a screen reader.
- **Fix shape:** Add a stable accessible name such as “Account menu”; keep the visible avatar/name treatment unchanged.
- **Acceptance:** Phone and desktop accessibility trees announce “Account menu,” and the menu still opens with keyboard, pointer, and touch.

### W4 — Separate artist-card navigation from favorite/rating controls

- **Evidence:** `targeted-results.json` (`artist-link-accessible-names`); `captures/artists--390--dark.png`; `web/src/features/entities/Card.tsx:58-103`.
- **Observed:** The cover link is announced as “Add favorite Rating,” not the artist name. Favorite and rating buttons are nested inside the link, which is invalid interactive nesting and produces a confusing accessibility tree.
- **Justification:** Users cannot reliably identify the destination, and assistive technology may activate or announce the nested controls unpredictably. The shared Card component means the structural fix improves all cover cards.
- **Fix shape:** Keep the cover Link and the positioned action overlay as siblings within one relative cover container; give string-titled links an explicit artist/album name. Preserve hover/focus/touch reveal behavior and context menus.
- **Acceptance:** The accessibility tree shows an “Ada Vector” link followed by sibling favorite/rating controls, with no button inside a link; visual captures match the prior layout at all three widths.

### W5 — Bring raw icon controls and switches up to the 48px hit-area floor

- **Evidence:** `targeted-results.json` (`touch-targets-*`); `captures/albums--390--dark.png`; `captures/settings-sidebar--390--dark.png`; `web/src/features/library-view/LibraryView.tsx:125-163`; `web/src/features/settings/pages/SettingsSidebar.tsx:89-104`; `web/src/contexts/NotificationContext.tsx:132-137`; `web/src/components/ui/switch.tsx:13-26`; `web/src/components/ui/checkbox.tsx:20-38`.
- **Observed:** Shuffle is 38×38, list/grid toggles 28×28, sidebar reorder controls about 31×31, toast dismiss 24×24, and bare switch/checkbox controls 20px or less. No pseudo-element or wrapper supplies a 48px target for the sampled raw controls. The canonical Button already has the correct invisible 48px overlay.
- **Justification:** Small targets increase missed taps, especially for playback and destructive/notification controls. This is a design-system floor, not a request to enlarge every visible icon.
- **Fix shape:** Add one reusable invisible hit-area utility and apply it to raw controls and compact primitives; do not change the compact visual register or create overlapping targets.
- **Acceptance:** Computed pseudo hit areas are at least 48×48 while visible dimensions remain unchanged; neighboring controls do not intercept each other’s taps.

### W6 — Reflow Home, the player, and Now Playing at 200% text size

- **Evidence:** `captures/text200-home--390--dark.png`, `captures/text200-now-playing--390--dark.png`, `captures/text200-now-playing--390--light.png`; `interaction-results.json` (`text-zoom-200`); `web/src/features/home/components/home-cards/FeaturedAlbum.tsx:33-93,146-197`; `web/src/features/player/PlayerBar.tsx:266-389`.
- **Observed:** At 390px with root text at 200%, Home clips the hero and creates main-region horizontal overflow; player metadata/controls overlap and are clipped by the fixed-height bar. Now Playing also crowds/clips content. Desktop at 200% has no document overflow.
- **Justification:** Text enlargement is a core accessibility requirement. The current phone layout hides track information and controls precisely when users need larger text.
- **Fix shape:** Replace fixed-height assumptions with content-driven minimums, allow metadata and controls to wrap or stack, and remove carousel/track widths that exceed their container. Keep normal-size layouts visually unchanged and account for the actual player height in anchored panels.
- **Acceptance:** At 200% on 390px, Home and Now Playing have no main/document horizontal overflow; all player text and transport controls remain readable and operable; normal 390/768/1440 captures show no regression.

### W7 — Prevent Settings → About from clipping at tablet width

- **Evidence:** `captures/settings-about--768--dark.png`; `populated-results.json` (the only normal-size main-overflow result); `web/src/features/settings/pages/SettingsAbout.tsx:20-39`.
- **Observed:** The unbroken repository URL forces the About card past the main region at 768px; the link is visibly cut off.
- **Justification:** Users cannot read the complete source URL and may not realize the region can scroll horizontally.
- **Fix shape:** Allow definition values to shrink and break long URLs safely; stack label/value rows when space is constrained rather than relying on horizontal scrolling.
- **Acceptance:** No main/document overflow at 768 or 390; the entire URL remains readable and clickable.

### W8 — Restore page orientation and a logical heading hierarchy

- **Evidence:** `populated-results.json` heading scans; `captures/tracks--1440--dark.png`; `web/src/features/tracks/pages/Tracks.tsx:134-167`; `web/src/features/organize/pages/Organize.tsx:48`; `web/src/features/admin/components/AdminShell.tsx:25,43`; `web/src/features/settings/components/SettingsCard.tsx:24`; `web/src/features/statistics/components/statistics-view/SectionCard.tsx:39`.
- **Observed:** Tracks has neither a visible page title nor an `h1`; Admin and Organize start at `h2`; Settings and Statistics jump from `h1` to `h3`.
- **Justification:** Missing titles reduce orientation for everyone. Missing/skipped heading levels make screen-reader outline navigation harder and obscure the page’s structure.
- **Fix shape:** Add the Tracks title through the shared LibraryView, promote page-level Admin/Organize headings to `h1`, and demote section-card headings to `h2` without changing their visual styles.
- **Acceptance:** Every swept route has one `h1` and no heading-level skips; Tracks gains a visible title consistent with Albums.

### N9 — Make plain-link focus use the same accent-visible register as buttons

- **Evidence:** `targeted-results.json` (`shell-focus-order`); `captures/verified-shell-focus-3--1440--dark.png`; `web/src/index.css:351-357`.
- **Observed:** Buttons have tokenized rings, while many plain links use the browser’s `1px auto` outline. Focus is visible, so this is consistency polish rather than a keyboard blocker.
- **Justification:** A single predictable focus language helps users track position and matches the documented accent-ring convention.
- **Fix shape:** Add a global accent `:focus-visible` outline for otherwise unstyled controls; retain underline-only field focus and existing component-specific rings.
- **Acceptance:** Plain metadata links show a 2px accent outline in light/dark/OLED; buttons and inputs show no doubled indicator.

### N10 — Give hub routes distinct document titles

- **Evidence:** `populated-results.json`: every hub from Home through Settings reports only `Sonarly`, while detail pages correctly report names such as `Low Orbit - Sonarly`; `web/src/hooks/useDocumentTitle.ts:1-10`; `web/src/App.tsx:411-452`.
- **Observed:** Browser tabs and history cannot distinguish Albums, Tracks, Playlists, Admin, or Settings sections.
- **Justification:** Distinct titles improve tab switching, history, bookmarks, and screen-reader orientation.
- **Fix shape:** Add a centralized route-title map that does not override detail-page titles.
- **Acceptance:** Examples: `Albums - Sonarly`, `Appearance - Sonarly`, `Admin - Sonarly`; detail titles remain unchanged.

### N11 — Replace the empty Home’s repeated sections with one useful next action

- **Evidence:** `captures/empty-home--1440--dark.png`, `captures/empty-home--390--dark.png`; `web/src/features/home/pages/HomePage.tsx:61-113`.
- **Observed:** A new user sees four mostly empty rows (“Most played,” “Random albums,” etc.) but no primary action on Home. Albums/Tracks contain the useful upload guidance instead.
- **Justification:** The first-run screen should explain the product’s next step, not require users to discover another catalog page before adding music.
- **Fix shape:** When every home collection is empty, render one shared EmptyState with a clear upload/library action; retain the normal sections for populated or partially populated libraries.
- **Acceptance:** A fresh library gets one concise explanation and one working action; partially populated homes keep their existing rows.

### N12 — Explain long retry sequences instead of showing only “Loading...”

- **Evidence:** `final-probes.json`, `error-final.json`, `captures/verified-albums-loading-fresh--1440--dark.png`, `captures/verified-albums-error-final--1440--dark.png`; `web/src/features/shell/PageState.tsx:36-51`; `web/src/hooks/useLibraryLists.ts:98-114`.
- **Observed:** Four failed requests precede the useful error/retry state. During the automatic retry sequence the only feedback is the generic delayed “Loading...” spinner. The final error state itself works.
- **Justification:** A long generic spinner looks hung and hides that recovery is already underway. This is feedback polish, not a broken error path.
- **Fix shape:** After a longer delay, add calm “Still trying…” / connection-trouble copy while preserving the current retry behavior and final error action.
- **Acceptance:** Fast loads remain silent for 300ms; slow retries explain the delay; the existing final error and Try again remain unchanged.

## User-requested follow-up items

### R1 — Stabilize the top-bar brand at enlarged text sizes

- **Evidence:** `fixed-captures/fixed-text200-player--390--dark.png` exposed the remaining issue during visual review; `web/src/features/shell/TopBar.tsx:281-330`.
- **Justification:** The brand is the anchor of the shell. Letting its dimensions scale with root text while the grid and surrounding controls compete for the same width produces a broken first impression and can squeeze out navigation.
- **Fix shape:** Keep the mark at 28px, make the header content-driven, preserve the full wordmark, and wrap controls to another row rather than truncating or overflowing at larger sizes.
- **Acceptance:** Normal 390px and desktop show the full Sonarly wordmark; at 200% the mark remains 28×28, the wordmark stays intact, and the header has no horizontal overflow.

### R2 — Show track covers after the number column in every track list except album detail

- **Evidence:** `captures/tracks--1440--dark.png` showed text-only track rows before implementation; the requested reference places cover thumbnails at the start of the title cell.
- **Justification:** Artwork makes rows faster to scan and gives tracks a consistent identity across catalog, search, playlist, and queue contexts. Album detail is redundant because its header already presents the same cover.
- **Fix shape:** Reuse one decorative 40px `TrackCover`, prefer album-level artwork, insert it as the first content of the title cell after `#`, and give only `SongTable` an album-context opt-out.
- **Acceptance:** Tracks, search, artist pages, playlists, queue, and genre/year/composer/label lists render decorative thumbnails after the number; album-detail rows contain no duplicate thumbnail.

### R3 — Keep secondary track columns visible on long titles

- **Evidence:** the cover-enabled Tracks capture exposed the table's unconstrained title column pushing duration and actions beyond the visible area; `web/src/features/library-view/LibraryList.tsx` and `web/src/components/ui/Table.tsx`.
- **Justification:** Cover thumbnails improve scanning, but they must not make artist, album, duration, or row actions unreachable or allow adjacent columns to overlap. Truncation plus an explicit horizontal fallback preserves readability when the viewport cannot fit the useful columns.
- **Fix shape:** Use fixed table layout with a 50% desktop / 40% compact title column, padded cells, and truncate/ellipsis on both headers and content, with full text in native title attributes. A 640px table minimum enables horizontal scrolling on narrower screens; below 1024px, secondary favorite/rating cells also collapse into the track detail/context paths.
- **Acceptance:** The deliberately long fixture title ellipsizes while artist, album, duration, and actions remain readable at desktop/tablet; phone layouts scroll horizontally without column overlap or page-level overflow. Compact row height and album-detail cover suppression are unchanged.

## Verified good

- **Core playback:** album Play starts playback; persistent player and Now Playing open at 1440/768/390 in dark/light/OLED; Queue/Lyrics tabs switch and Close returns to the album (`verified-now-playing-*`).
- **Playlist lifecycle:** create through the UI, success feedback, generate public link, anonymous guest playlist at desktop and phone, revoke confirmation, delete confirmation, and return to collection all pass (`verified-playlist-created-toast--1440--dark.png`, `verified-guest-playlist-*`, `verified-revoke-confirm--1440--dark.png`, `verified-delete-playlist-confirm--1440--dark.png`).
- **Smart playlists:** type conversion confirmation and rule editor render and operate (`interaction-smart-playlist-editor--1440--dark.png`).
- **Appearance:** live theme/accent preview, save, and restoration work; light/dark/OLED render coherently; 33 theme-contrast tests and three appearance-parity tests pass.
- **Keyboard basics:** skip link is the first stop and activates `#main-content`; create dialog traps native Tab; smart/upload/admin dialogs have accessible names; mobile navigation opens and closes with Escape.
- **Reduced motion:** computed animation/transition durations are empty of active motion with `prefers-reduced-motion: reduce`.
- **Loading and failure:** delayed loading appears rather than flashing immediately; after four failures, Albums shows the injected server message and Try again (`verified-albums-error-final--1440--dark.png`); boot failure has its own recovery screen.
- **Responsive normal text:** no document horizontal overflow across the 144-capture populated matrix. The only main-region overflow is W7. Album grids morph cleanly to two columns on phone, and hover-reveal card actions are visible under touch emulation.
- **Content states:** setup/login in both themes; empty Home, Albums, Tracks, Playlists, Statistics, Settings, and Admin; populated list/grid/detail/search/settings/admin states all captured.
- **Static design hygiene:** token drift passes (444 TS/TSX files, 2 CSS files, 71 custom properties); design-system machine audit has zero criticals; one appearance writer; images have alt attributes; canvas warnings resolve `--md-sys-color-on-surface` through `getComputedStyle` and are accepted.
- **Locale:** login remains consistently English under an `es-ES` browser locale; no mixed-language chrome observed.

## Retracted or corrected suspicions

- The first album “error state” probes were invalid because cached data or an overly narrow route glob prevented interception. A fresh context with `**/api/albums**` proved both delayed loading and the final recovery state; no product finding was filed.
- Initial generic DOM name scanning marked artist cover links simply “unnamed.” Browser ARIA snapshots refined the actual defect: they are named “Add favorite Rating,” leading to W4 rather than a false zero-name claim.
- The populated capture’s initial inability to start playback was a probe selector targeting the disabled player-bar Play button. Corrected probes pass; no playback defect was filed.
- The create/share/delete probe’s More-actions failure was an ambiguous selector matching both main content and the player. Scoping to `main` produced a full pass.
- Prior audit items now verified fixed include modal entry animation and body scroll lock, queue focus restoration, plain players popover semantics, metadata/lyrics icon labels, upload close disabling, drag/drop styling alignment, disabled ghost/segmented controls, shared Button use in error surfaces, sidebar playlist accessible descriptions, chrome surface consistency, and delayed loading.
- The optional bridge E2E’s first test fails because it compares equivalent computed colors in different serialization forms (`rgb(22,20,18)` versus `color(srgb …)`). Its second accent-seam test and all contrast/parity unit tests pass. This baseline test-normalization issue is not counted as a UI finding.

## Scope not covered

- Chromium only; no Firefox/WebKit rendering pass.
- No physical screen reader (NVDA/JAWS/VoiceOver/TalkBack) and no physical phone; findings use browser accessibility trees, native keyboard input, and touch emulation.
- The 200% pass simulates root text enlargement; it does not test every OS/browser zoom combination.
- Admin is the primary authenticated role. Anonymous guest sharing is covered; non-admin library scoping and member edit-role UX were not exercised end to end.
- Upload and metadata/admin forms were opened and inspected, but file ingestion, external metadata fetching, organize execution, and background-job completion were not run end to end.
- OpenSubsonic/third-party native clients are outside this web UI audit.
- This is not a performance profile or a formal WCAG conformance certification.

## Visual verification

- **Captures:** `captures/` beside this report; contact sheets: `contact-first-run.jpg`, `contact-dark-1440.jpg`, `contact-dark-768.jpg`, `contact-dark-390.jpg`, `contact-light-1440.jpg`, `contact-oled-1440.jpg`.
- **Surfaces exercised:** setup, login/error, Home, Albums, Tracks, Artists, Album Artists, Genres, Years, Composers, Labels, Playlists, Statistics, Organize, all Admin pages, all Settings pages, Search songs/albums, album/track/artist/genre/year/composer/label/playlist details, Now Playing, and guest playlist.
- **States exercised:** empty, populated, hover/focus, dialog/menu open, loading, error, offline, playing, lyrics, sharing, destructive confirmation, touch, 200% text, reduced motion, light/dark/OLED, and blue accent preview.
- **Reference-gallery comparison:** canonical shell, cards, lists/tables, settings, dialogs, menus, buttons, empty/loading/error states were judged against the RosellRamos critique list; registered Sonarly identity deviations were not re-filed as defects.
- **Limitations:** Scope exclusions above; optional bridge E2E baseline normalization failure noted under Retractions.
