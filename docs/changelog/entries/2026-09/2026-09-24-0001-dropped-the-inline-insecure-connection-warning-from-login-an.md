### v0.5.0 — Removed

- Dropped the inline insecure-connection warning from login and setup pages.
- Legacy Subsonic plaintext/`enc:` password authentication (use token/salt or API keys).
- Dead `cover_art` text columns on `songs`/`albums` (migration 046), dead code paths (`api-keys` generators, scan-repository helpers, `listening-stats` repository, `readTags` alias), the duplicate `/songs` page, and the unimplemented Album Types nav entry.
