# Changelog

This project records shipped work **one file per change** under `docs/changelog/entries/`, compiled into readable monthly pages.

- **Read:** [changelog index](docs/changelog/README.md) — links to every monthly page and the latest entries.
- **Write:** add one fragment in `docs/changelog/entries/YYYY-MM/` and run `node scripts/changelog.mjs --write`. Rules and the entry template are in [Adding an entry](docs/changelog/README.md#adding-an-entry).
- Never edit generated month pages directly; edit fragment files and rebuild.
