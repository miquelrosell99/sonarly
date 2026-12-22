### v3.1.2 — Changed

- **Corner radii fully on tokens**: the last raw Tailwind radii (`rounded-md/lg/xl/2xl` and bare `rounded`, ~150 usages) are replaced by the design-system token family — cards and cover art 20px, list-row highlights and small controls 8px, floating panels 8px. A few surfaces move 12/16px → 20px as part of the standardization (RosellRamos DS audit 2026-10-15).
- **Type scale completes**: new `3xs` (11px) and `badge` (em-relative explicit-tag) font tokens retire the last arbitrary font sizes.
- **Queue popover focuses on open**: keyboard users now land inside the queue dialog instead of tabbing through the page behind it.
