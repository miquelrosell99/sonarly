### v3.0.0 — Fixed

- **Accent palette classes silently missing from production builds** (latent Tailwind 3.4 bug): hand-written rules inside `@layer base` were intermittently dropped — the brown/orange/teal/yellow accent options did nothing for weeks, and the monochrome accent regressed during the rebrand. The accent system now lives outside the layer (which also makes overrides win by cascade design); verified present across consecutive builds.
