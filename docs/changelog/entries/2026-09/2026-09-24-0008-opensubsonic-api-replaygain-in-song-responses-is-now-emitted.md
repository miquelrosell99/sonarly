### v0.7.0 — Fixed

- OpenSubsonic API: `replayGain` in song responses is now emitted as the spec-shaped ReplayGain object (`{ "trackGain": … }`) instead of a bare number, which caused Music Assistant library syncs to fail with a `SearchResult3` validation error.
- OpenSubsonic API: song responses now also include the legacy `isrc` alias alongside `isrcs` so clients that only read the older field (e.g. Music Assistant via py-opensonic) receive ISRCs.
