// Watcher polls the library roots for mtime/size changes and enqueues a
// coalesced resync scoped to each root that drifted from its snapshot.
//
// The Go server polls unconditionally, for three reasons: (1) pure Go, zero CGO/dependencies;
// (2) the target deployment is a self-hosted NAS/SMB share, where inotify is
// unreliable or absent and every robust setup ends up on polling anyway;
// (3) polling gives an atomic root snapshot per cycle, which is exactly the
// input resync coalescing wants. Dotfiles are skipped, so our own temp and
// atomic-write leftovers (.sonarly-tmp-*) never trigger scans. An
// unmounted root reads as unreadable: its previous snapshot is carried
// forward untouched so it neither fires a removal storm nor loses its
// baseline, and the scanner's root readability probe backs that up.
package library

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// DefaultWatchInterval is the poll cadence when the config leaves it unset.
const DefaultWatchInterval = 5 * time.Second

type fileState struct {
	mtime int64
	size  int64
}

type watchRoot struct {
	libraryID string
	path      string
}

func (r watchRoot) key() string {
	if r.libraryID != "" {
		return "lib:" + r.libraryID
	}
	return "path:" + r.path
}

// Watcher is a polling filesystem watcher over the configured library roots.
type Watcher struct {
	db           *sql.DB
	queue        *Queue
	log          *slog.Logger
	interval     time.Duration
	fallbackRoot string
	// snapshot holds the last observed audio file set per library root key.
	snapshot map[string]map[string]fileState
	// rootsSeen lets us log root set changes once (keyed by root key).
	rootsSeen map[string]bool
}

func NewWatcher(db *sql.DB, queue *Queue, log *slog.Logger, interval time.Duration, fallbackRoot string) *Watcher {
	if interval <= 0 {
		interval = DefaultWatchInterval
	}
	return &Watcher{
		db:           db,
		queue:        queue,
		log:          log,
		interval:     interval,
		fallbackRoot: fallbackRoot,
		snapshot:     map[string]map[string]fileState{},
		rootsSeen:    map[string]bool{},
	}
}

// Run polls until ctx is cancelled. The first poll only records the
// baseline: files that existed before startup are not "changes" (boot
// already enqueues an initial scan). Each drifting root enqueues a resync
// scoped to its own library ID (or the global payload for the legacy
// empty-table fallback root), so a change in one library never triggers
// cross-library scans and pending resyncs coalesce per target library.
func (w *Watcher) Run(ctx context.Context) {
	w.log.InfoContext(ctx, "library watcher started", "interval", w.interval.String())
	ticker := time.NewTicker(w.interval)
	defer ticker.Stop()
	first := true
	for {
		if err := w.poll(ctx, first); err != nil && !errors.Is(err, context.Canceled) {
			w.log.WarnContext(ctx, "watch poll failed", "err", err)
		}
		if err := ctx.Err(); err != nil {
			w.log.InfoContext(ctx, "library watcher stopped")
			return
		}
		first = false
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// poll takes per-root snapshots and enqueues one coalesced resync per drifted
// root. On poll errors it still records completed roots and returns the joined
// error so one failed enqueue does not starve the other libraries.
func (w *Watcher) poll(ctx context.Context, initial bool) error {
	roots, err := w.roots(ctx)
	if err != nil {
		return err
	}

	seenRoots := map[string]bool{}
	nextSnapshot := make(map[string]map[string]fileState, len(roots))
	var errs []error
	for _, root := range roots {
		if err := ctx.Err(); err != nil {
			return errors.Join(append(errs, err)...)
		}
		key := root.key()
		seenRoots[key] = true
		if !w.rootsSeen[key] {
			w.log.InfoContext(ctx, "watching library root", "root", root.path)
		}

		current := map[string]fileState{}
		if err := w.scanRoot(ctx, root.path, current); err != nil {
			// Unreadable root: carry its previous snapshot forward so neither
			// a removal storm nor a duplicate baseline fires on recovery.
			w.log.WarnContext(ctx, "watch poll: root unreadable", "root", root.path, "err", err)
			if prev, ok := w.snapshot[key]; ok {
				nextSnapshot[key] = prev
			}
			continue
		}
		nextSnapshot[key] = current
		if initial {
			continue
		}

		added, changed, removed := diffSnapshots(w.snapshot[key], current)
		if added == 0 && changed == 0 && removed == 0 {
			continue
		}
		w.log.InfoContext(ctx, "library change detected, enqueueing resync",
			"root", root.path, "libraryId", root.libraryID,
			"added", added, "changed", changed, "removed", removed)
		if _, err := w.queue.Push(ctx, JobTypeResync, ScanPayload{LibraryID: root.libraryID}); err != nil {
			errs = append(errs, err)
		}
	}

	w.snapshot = nextSnapshot
	w.rootsSeen = seenRoots
	return errors.Join(errs...)
}

// roots lists the current library roots (falling back to the configured
// library path with an empty library ID, as the scanner does).
func (w *Watcher) roots(ctx context.Context) ([]watchRoot, error) {
	rows, err := w.db.QueryContext(ctx, `SELECT id, path FROM libraries ORDER BY path`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var roots []watchRoot
	for rows.Next() {
		var r watchRoot
		if err := rows.Scan(&r.libraryID, &r.path); err != nil {
			return nil, err
		}
		roots = append(roots, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(roots) == 0 && w.fallbackRoot != "" {
		roots = append(roots, watchRoot{path: w.fallbackRoot})
	}
	return roots, nil
}

// scanRoot stats every audio file under root into out. Dotfiles are skipped,
// including crashed atomic-tag-rewrite leftovers.
func (w *Watcher) scanRoot(ctx context.Context, root string, out map[string]fileState) error {
	entries, err := os.ReadDir(root)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if err := ctx.Err(); err != nil {
			return err
		}
		if strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		full := filepath.Join(root, entry.Name())
		if entry.IsDir() {
			if err := w.scanRoot(ctx, full, out); err != nil {
				w.log.WarnContext(ctx, "watch poll: cannot read directory", "dir", full, "err", err)
			}
			continue
		}
		if !AUDIO_EXTS[strings.ToLower(filepath.Ext(entry.Name()))] {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		out[full] = fileState{mtime: info.ModTime().UnixMilli(), size: info.Size()}
	}
	return nil
}

func diffSnapshots(prev, current map[string]fileState) (added, changed, removed int) {
	for path, state := range current {
		old, ok := prev[path]
		switch {
		case !ok:
			added++
		case old != state:
			changed++
		}
	}
	for path := range prev {
		if _, ok := current[path]; !ok {
			removed++
		}
	}
	return added, changed, removed
}
