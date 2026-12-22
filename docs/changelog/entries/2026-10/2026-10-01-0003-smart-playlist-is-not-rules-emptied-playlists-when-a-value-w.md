### v2.3.4 — Fixed

- **Smart playlist "is not" rules emptied playlists when a value was unset**: a rule like "Release type is not Soundtrack" compiled to a bare `!=` comparison, which SQL treats as false for NULL — and most albums have no release type, so the playlist matched nothing. String `isNot` now also matches songs where the field is unset, consistent with `notContains` and numeric `isNot`.
