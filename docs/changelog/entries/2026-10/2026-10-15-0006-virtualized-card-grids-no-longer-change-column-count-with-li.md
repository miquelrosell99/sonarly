### v3.1.3 — Fixed

- **Virtualized card grids no longer change column count with list length**: `VirtualGrid` still derived its 3-column step from the pre-3.1.0 640px boundary while the CSS grids moved to 480px, so a grid rendered 2 columns below and 3 columns above the 150-item virtualization threshold at 480–640px widths. Both paths now step at 480px (RosellRamos DS audit 2026-10-15, grids sweep).
- **Touch-target floor (≥44px) closes its last gaps**: the home featured-album pager dots become 44px hit areas (dot as inner span); the inline row-hover play button, the queue Auto-DJ refresh/tune buttons, and the expanded-sidebar playlist header buttons get the coarse-pointer 44px bump already used by the favorite/star buttons; the seek/volume sliders and Auto DJ segmented controls grow to 44px on coarse pointers.
- **Card titles are semibold as documented**: `Card.tsx` title weight now matches `docs/developers/design-language.md`.
