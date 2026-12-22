### v3.1.6 — Changed

- **Loading feedback follows the design-system choreography**: a new `useDelayedVisible` hook keeps spinners and route skeletons hidden for the first 300ms, so fast loads no longer flash affordances (page states, the add-to-playlist picker, lazy-route fallbacks).
- **Selection idioms unified**: selected rows in the library picker use accent text + a check mark instead of a full-row accent fill; drag-over feedback uses the same quiet hover fill everywhere; draggable rows show a grab cursor; selected playing/current rows everywhere rely on the small-indicator + accent-text idiom.
- **Accent stays off chrome**: statistics section icons, the "Listening time" eyebrow, and top-3 rank badges go quiet (foreground tones); the settings rail paints its active indicator as a real element instead of an inset box-shadow.
- **The "no playlists yet" picker state** now uses the standard empty-state composition with a "Create playlist" shortcut.
