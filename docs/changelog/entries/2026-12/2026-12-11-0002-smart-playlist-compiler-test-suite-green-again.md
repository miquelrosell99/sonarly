### v3.1.26 — Fixed

- **Smart-playlist compiler test suite green again**: `TestCompilerUserFields`'s `lastplayed inTheLast` arm hardcoded a 300-day window against fixture timestamps seeded at fixed dates, while the compiler compares against the wall clock (`datetime('now')`) — the arm silently expired on 2026-10-28 and failed deterministically after. The windows are now sized from the fixture dates at test runtime (plus a new arm pinning the include/exclude boundary). Test-only fix; compiler behavior unchanged.
