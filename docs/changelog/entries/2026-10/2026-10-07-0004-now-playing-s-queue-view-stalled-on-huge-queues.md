### v2.3.8 — Fixed

- **Now Playing's queue view stalled on huge queues**: the queue editor rendered every row so drag-reorder could work — a whole-library shuffle means mounting thousands of rows (seconds of frozen UI). Queues above 500 items now use the same windowed renderer as the library lists; drag-reorder is impractical at that scale anyway, and Auto-DJ picks keep their per-row badge instead of the grouped section header.
