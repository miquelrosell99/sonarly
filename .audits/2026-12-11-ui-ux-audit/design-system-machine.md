## UI Audit: /home/miquelrosell/Proyectos/sonarly/web

Token file: src/index.css (71 tokens defined) · source files scanned: 344 · register: ../.agents/design-overrides.md

### Critical (must fix) — 0
  → Each finding names its owner below; fix the owner, not the symptom.

### Warnings (should fix) — 2
- [ ] `src/features/songs/components/synced-lyrics-editor/useSyncedLyricsEditor.ts` — canvas-paint: fillStyle = `hsl(${fg} / ${t <= currentTime ? 0.32 : 0.18})` — verify it resolves a token
- [ ] `src/features/songs/components/synced-lyrics-editor/useSyncedLyricsEditor.ts` — canvas-paint: fillStyle = gradient — verify it resolves a token

### Notes — 8
- src/components/ui/dropdown-menu.tsx — undefined-token: --radix-dropdown-menu-content-available-height — family cited in the register (PASS-with-note)
- src/components/ui/select.tsx — undefined-token: --radix-select-trigger-height — family cited in the register (PASS-with-note)
- src/components/ui/select.tsx — undefined-token: --radix-select-trigger-width — family cited in the register (PASS-with-note)
- src/features/player/PlayerBar.tsx — undefined-token: --now-playing-color — family cited in the register (PASS-with-note)
- src/features/statistics/statistics.css — undefined-token: --stagger — family cited in the register (PASS-with-note)
- src/features/statistics/statistics.css — undefined-token: --stagger — family cited in the register (PASS-with-note)
- src/features/statistics/statistics.css — undefined-token: --stagger — family cited in the register (PASS-with-note)
- tailwind.config.js — undefined-token: --role — family cited in the register (PASS-with-note)

### Fix routing — law vs template vs identity vs app
Every finding belongs to exactly one owner; fixing the wrong layer re-creates v1 drift:
- CATALOG COPY — re-run the shadcn-bridge normalization checklist; if already normalized, re-copy from the fleet registry/skill and re-apply exceptions
- APP CODE — fix here

- **Registered identity is not a violation.** When a value matches an entry in the
  app’s design-overrides register (cited as palette/accent/type identity), the
  finding is PASS-with-note. Verify the citation; never "fix" a registered decision.
- **Version stamps are a hint, not proof.** A stale stamp → diff against the skill’s
  current template, re-copy, re-apply registered exceptions. A current stamp does NOT
  exempt a file from the drift gate — the gate decides compliance, the stamp only
  says which version the copy started from.

### Appearance seam
- runtime writers of data-theme/data-accent/data-oled: 1 ✓
  - src/stores/themeStore.ts
- pre-paint bootstrap: present (index.html) — must mirror the runtime resolver exactly (parity test, components/web-patterns.md)

### Visual evidence (mandatory — machinery/audit.md §11)
- captures: <paths — one per surface × viewport 1440/768/390>
- surfaces exercised: <names>
- states exercised: <hover/focus/loading/empty/error — initial renders alone are false confidence>
- reference-gallery comparison: <which canonical surfaces, or "n/a">
- limitations: <what could not be rendered, and why — or "none">

A visual claim without captures is a Critical. A capture of the happy path alone is half
the evidence — interactions, overflow, focus visibility, and empty/error states are
where drift actually lives. Static findings above are only half the audit.
