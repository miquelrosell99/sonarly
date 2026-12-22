package uploads

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
)

// bytesPerGB is the decimal GB unit shown in Admin → Users (1 GB = 10^9 bytes).
const bytesPerGB int64 = 1_000_000_000

var (
	ErrQuotaExceeded  = errors.New("storage quota exceeded")
	ErrNonMusicUpload = errors.New("only MP3, FLAC, OGG, and M4A music files are allowed (no hidden folders)")
)

// IsMusicUploadPath reports whether rel is a safe relative path to a music
// audio file the scanner indexes (library.AUDIO_EXTS). Hidden/dot segments and
// backslash separators are rejected so uploaded libraries stay clean.
func IsMusicUploadPath(rel string) bool {
	if rel == "" || strings.Contains(rel, "\\") || !IsSafeRelativePath(rel) {
		return false
	}
	for _, seg := range strings.Split(rel, "/") {
		if seg == "" || seg == "." || seg == ".." || strings.HasPrefix(seg, ".") {
			return false
		}
	}
	return library.AUDIO_EXTS[strings.ToLower(filepath.Ext(rel))]
}

// dirBytes sums regular (non-symlink) file sizes under root. A missing root
// reports 0 bytes; other read errors propagate so a quota check never guesses.
func dirBytes(root string) (int64, error) {
	var total int64
	err := filepath.WalkDir(root, func(_ string, d fs.DirEntry, err error) error {
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return nil
			}
			return err
		}
		if d.IsDir() || !d.Type().IsRegular() {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return nil
			}
			return err
		}
		total += info.Size()
		return nil
	})
	if errors.Is(err, os.ErrNotExist) {
		return 0, nil
	}
	return total, err
}

func (h *Handler) storageQuotaBytes(ctx context.Context, userID string) (int64, error) {
	var gb float64
	if err := h.repo.db.QueryRowContext(ctx,
		`SELECT COALESCE(storage_quota_gb, 0) FROM users WHERE id = ?`, userID).Scan(&gb); err != nil {
		return 0, err
	}
	if gb <= 0 {
		return 0, nil
	}
	limit := int64(gb * float64(bytesPerGB))
	if limit < 1 {
		limit = 1
	}
	return limit, nil
}

// checkUserLibraryQuota enforces users.storage_quota_gb for non-admin uploads:
// projected = current library folder bytes + logical uploaded bytes still in
// active sessions for that library (counted from chunks/, which holds every
// uploaded byte once and is never double-counted by reassembly copies in
// files/), minus replacingPath's current size on a chunk re-PUT, plus extraBytes.
// Callers hold h.quotaMu around the check and the write so concurrent requests
// cannot race past the limit. A zero quota disables walking and limit checks.
func (h *Handler) checkUserLibraryQuota(ctx context.Context, userID, libraryID, replacingPath string, extraBytes int64) error {
	limit, err := h.storageQuotaBytes(ctx, userID)
	if err != nil || limit == 0 {
		return err
	}
	var libPath string
	if err := h.repo.db.QueryRowContext(ctx, `SELECT path FROM libraries WHERE id = ?`, libraryID).Scan(&libPath); err != nil {
		return err
	}
	used, err := dirBytes(libPath)
	if err != nil {
		return err
	}
	sessions, err := h.repo.List(ctx)
	if err != nil {
		return err
	}
	for _, s := range sessions {
		if s.LibraryID != libraryID {
			continue
		}
		b, err := dirBytes(filepath.Join(h.sessionDir(s.ID), "chunks"))
		if err != nil {
			return err
		}
		used += b
	}
	if replacingPath != "" {
		if info, err := os.Stat(replacingPath); err == nil && info.Mode().IsRegular() {
			used -= info.Size()
		}
	}
	if used+extraBytes > limit {
		return ErrQuotaExceeded
	}
	return nil
}

func sessionHasOnlyMusic(sessionDir string) (bool, error) {
	filesDir := filepath.Join(sessionDir, "files")
	allMusic := true
	err := filepath.WalkDir(filesDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return nil
			}
			return err
		}
		if d.IsDir() || !d.Type().IsRegular() {
			return nil
		}
		rel, err := filepath.Rel(filesDir, path)
		if err != nil || !IsMusicUploadPath(rel) {
			allMusic = false
			return filepath.SkipAll
		}
		return nil
	})
	return allMusic, err
}
