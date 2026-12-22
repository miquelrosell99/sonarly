### v3.1.4 — Fixed

- **Player bar height is a single source of truth**: `PLAYER_BAR_HEIGHT` (new `web/src/lib/playerBarHeight.ts`) replaces the triplicated 96px — the bar's inline style plus the Queue/Auto-DJ popover clamp math — so the popovers can never mis-position if the bar height changes.
- **Mobile nav drawer respects the notch**: the drawer header pads `env(safe-area-inset-top)`, so the close button no longer collides with notches in landscape.
