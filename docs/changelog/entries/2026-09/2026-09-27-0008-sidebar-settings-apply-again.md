### v2.3.1 — Fixed

- **Sidebar settings apply again**: the sidebar now honors `visible: false` (hidden sections stay hidden), renders the playlists section only when its config item is visible, and reads the playlists collapsed state from the sidebar config. Changes apply live on save.
- **Conflicting files card**: the admin status count used a looser SQL filter than the conflicts list, so the card could show thousands (any parenthetical title) while the list returned none — and an empty list encoded as JSON `null`, crashing the modal. The count and the list now share one strict collision-suffix definition, and an empty result returns `[]`.
- **Dates render day-first (DD/MM/YYYY, 24h) everywhere** — latest ingest, ingest history/report, system tasks, and queue-saved playlist names — via a shared `formatDate` helper, instead of the browser-locale US ordering.
- **Settings/Admin tabs**: the active tab no longer shows a hover background that made its label unreadable.
