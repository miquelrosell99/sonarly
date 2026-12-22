### v3.1.25 — Verified
- `pnpm install && pnpm -r build` (bundle budget clean) + `pnpm test` (108 files, 821 tests green — including the token-drift gate at its widened seam and the theme-contrast suite over the tinted ladders). The Go gate cannot run on this host (no Go toolchain installed); the release workflow's image build compiles the untouched server as the authoritative check.
