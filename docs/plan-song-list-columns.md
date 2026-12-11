# Song list column settings

## Goal

Make Favorite and Rating independently configurable song-list columns, offer the full useful song-metadata field set as opt-in columns, and open column configuration in a modal.

## Approach

- Extend `LibraryView` so row favorite/rating controls become regular configurable columns when `columnConfigKey` is enabled, preserving their current visible defaults and behavior without a configuration key.
- Centralize the full song-column catalog in `createSongColumns`, shared by Tracks, search results, and artist tracks. Existing columns stay visible by default; all additional metadata fields are opt-in.
- Replace the `ColumnConfigMenu` popover with the shared `Modal`, with a local draft and Save/Cancel footer. Only Save updates the table or storage; the X, Cancel, Escape, and backdrop discard edits. Fixed row actions and the Title lock icon are not shown.
- Embed cover art in Title across song lists, with the album-detail track list opting out through `showCover={false}`; no standalone Image column.
- Keep the existing `useColumnConfig` localStorage format so saved configurations continue to work; new columns are appended by the existing merge logic and optional fields default to hidden.
- Add regression coverage for hiding, reordering, and interacting with Favorite/Rating, and for modal keyboard/focus behavior.
- Update the reusable-component and user documentation, then capture the Tracks column-settings modal at 1440, 768, and 390 pixels.

## Verification

Run the focused Vitest files, the full web build/test/token gates, and the full Go build/vet/test gate. Exercise the real Tracks view in a browser before landing.
