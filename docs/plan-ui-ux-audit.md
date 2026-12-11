# UI/UX audit implementation plan

Source report: `.audits/2026-12-11-ui-ux-audit/report.md` in the main checkout.

1. Fix shared interaction semantics: modal autofocus/restoration, context-menu target focus, account accessible name, and Card link/action structure (W1–W4).
2. Add the reusable 48px hit-area utility to raw compact controls and primitives (W5).
3. Reflow phone Home/player/Now Playing at 200% text and remove the tablet About overflow (W6–W7).
4. Repair page and section heading levels (W8), then add global link focus and distinct hub document titles (N9–N10).
5. Stabilize the top-bar brand at enlarged text sizes, add decorative track-cover thumbnails after the number column in every track list except album detail, and constrain table columns with fixed layout plus ellipsis.
6. Add regression tests for each changed behavior and run the full web build/test gates plus server build/vet/tests.
7. Build the worktree into a fresh disposable container, rerun the affected live flows, and capture 1440/768/390 evidence. Commit, merge, release, and deploy only after those checks pass.

N11 (empty-Home consolidation) and N12 (long-retry feedback) remain separately prioritized follow-up polish unless the core slice exposes a low-risk shared implementation.

Status: implemented and verified in the disposable final container. Production build, bundle budget, token drift, 844 web tests, Go vet, and the full Go suite pass. All 20 live probes pass, including 57px track rows, album-detail cover suppression, and a full, wrapping top-bar wordmark at 200% text.
