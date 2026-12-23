package library

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

// UserLibraryHealInterval is how often the auto-healer re-checks managed user
// folders, rows and owner grants between startups.
const UserLibraryHealInterval = 10 * time.Minute

// UserLibraryManager provisions and self-heals one app-managed personal library
// per user (including admins) under root at <root>/<user id>. Non-admin content
// access still runs through user_libraries (owner_user_id drives lifecycle
// only); admins keep global content scope but never see other users' personal
// libraries in the picker.
type UserLibraryManager struct {
	db          *sql.DB
	root        string
	log         *slog.Logger
	enqueueScan func(ctx context.Context, libraryID string)
}

func NewUserLibraryManager(db *sql.DB, root string, log *slog.Logger, enqueueScan func(context.Context, string)) *UserLibraryManager {
	if log == nil {
		log = slog.Default()
	}
	root = strings.TrimSpace(root)
	if root != "" {
		if abs, err := filepath.Abs(root); err == nil {
			root = filepath.Clean(abs)
		} else {
			root = filepath.Clean(root)
		}
	}
	return &UserLibraryManager{db: db, root: root, log: log, enqueueScan: enqueueScan}
}

func (m *UserLibraryManager) Enabled() bool { return m.root != "" }

// Root returns the cleaned absolute container path of the user libraries root.
func (m *UserLibraryManager) Root() string { return m.root }

// UserCreateHook adapts EnsureUserInTx to users.Service.SetUserLibraryHook:
// folder/row/grant writes join the user transaction and scan enqueue runs in
// the returned post-commit callback.
func (m *UserLibraryManager) UserCreateHook(ctx context.Context, tx *sql.Tx, userID, username string, isAdmin bool) (func(), error) {
	libraryID, needScan, err := m.EnsureUserInTx(ctx, tx, userID, username, isAdmin)
	if err != nil || !needScan {
		return nil, err
	}
	return func() { m.scan(context.WithoutCancel(ctx), libraryID) }, nil
}

// EnsureUserInTx creates (or verifies) the user's folder, libraries row and
// owner grant inside the caller's user-creation transaction. Admins are
// provisioned too (the isAdmin parameter is kept for hook signature parity).
// It returns needScan when a library row was created or a missing folder was
// recreated, so the caller can enqueue a scan AFTER committing the transaction
// (never call Queue.Push while holding SQLite's write transaction). It never
// creates the root directory itself and never touches non-owner grants.
func (m *UserLibraryManager) EnsureUserInTx(ctx context.Context, tx *sql.Tx, userID, username string, _ bool) (libraryID string, needScan bool, err error) {
	if !m.Enabled() {
		return "", false, nil
	}
	if !safeUserDirSegment(userID) {
		return "", false, fmt.Errorf("user id %q is not a safe folder name", userID)
	}
	if err := checkUserLibraryRootReady(m.root); err != nil {
		return "", false, err
	}
	if err := m.validateNoOverlap(ctx, tx); err != nil {
		return "", false, err
	}

	dir := filepath.Join(m.root, userID)
	folderMissing := false
	info, statErr := os.Stat(dir)
	switch {
	case statErr == nil && !info.IsDir():
		return "", false, fmt.Errorf("user library path %s exists and is not a directory", dir)
	case os.IsNotExist(statErr):
		folderMissing = true
		if err := os.MkdirAll(dir, 0o750); err != nil {
			return "", false, fmt.Errorf("create user library folder %s: %w", dir, err)
		}
	case statErr != nil:
		return "", false, fmt.Errorf("stat user library folder %s: %w", dir, statErr)
	}

	var existingID string
	err = tx.QueryRowContext(ctx, `SELECT id FROM libraries WHERE owner_user_id = ?`, userID).Scan(&existingID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", false, fmt.Errorf("look up user library for %s: %w", userID, err)
	}
	if errors.Is(err, sql.ErrNoRows) {
		libraryID = uuid.NewString()
		now := time.Now().UTC().Format(time.RFC3339)
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO libraries (id, name, path, organize_pattern, is_default, owner_user_id, created_at, updated_at)
			 VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
			libraryID, userLibraryDisplayName(username), dir, userLibraryOrganizePattern(ctx, tx), userID, now, now); err != nil {
			return "", false, fmt.Errorf("insert user library: %w", err)
		}
		needScan = true
	} else {
		libraryID = existingID
		needScan = folderMissing
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT OR IGNORE INTO user_libraries (user_id, library_id) VALUES (?, ?)`,
		userID, libraryID); err != nil {
		return "", false, fmt.Errorf("grant owner user library access: %w", err)
	}
	return libraryID, needScan, nil
}

// Reconcile checks root health and non-overlap once, then ensures every user's
// folder, library row and owner grant (admins included) in its own short
// transaction so one failing user does not starve the rest. Scan jobs for
// created/recreated libraries are enqueued after each transaction commits.
func (m *UserLibraryManager) Reconcile(ctx context.Context) error {
	if !m.Enabled() {
		return nil
	}
	if err := checkUserLibraryRootReady(m.root); err != nil {
		return err
	}
	if err := m.validateNoOverlap(ctx, m.db); err != nil {
		return err
	}

	rows, err := m.db.QueryContext(ctx, `SELECT id, username, is_admin FROM users ORDER BY id`)
	if err != nil {
		return fmt.Errorf("list users: %w", err)
	}
	type targetUser struct {
		id, username string
		isAdmin      bool
	}
	var targets []targetUser
	for rows.Next() {
		var u targetUser
		if err := rows.Scan(&u.id, &u.username, &u.isAdmin); err != nil {
			rows.Close()
			return fmt.Errorf("scan user: %w", err)
		}
		targets = append(targets, u)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("iterate users: %w", err)
	}
	rows.Close()

	var errs []error
	for _, u := range targets {
		if err := ctx.Err(); err != nil {
			return errors.Join(append(errs, err)...)
		}
		tx, err := m.db.BeginTx(ctx, nil)
		if err != nil {
			errs = append(errs, fmt.Errorf("begin user library reconcile for %s: %w", u.id, err))
			continue
		}
		libraryID, needScan, provErr := m.EnsureUserInTx(ctx, tx, u.id, u.username, u.isAdmin)
		if provErr != nil {
			tx.Rollback()
			errs = append(errs, fmt.Errorf("user %s: %w", u.username, provErr))
			continue
		}
		if err := tx.Commit(); err != nil {
			errs = append(errs, fmt.Errorf("commit user library for %s: %w", u.username, err))
			continue
		}
		if needScan {
			m.log.InfoContext(ctx, "user library auto-heal reconciled", "userId", u.id, "libraryId", libraryID, "path", filepath.Join(m.root, u.id))
			m.scan(ctx, libraryID)
		}
	}
	return errors.Join(errs...)
}

// Run runs Reconcile on UserLibraryHealInterval until ctx is cancelled.
// Transient heal errors are logged and retried on the next tick; they never
// fall back to creating a missing root on the container overlay filesystem.
func (m *UserLibraryManager) Run(ctx context.Context) {
	if !m.Enabled() {
		return
	}
	ticker := time.NewTicker(UserLibraryHealInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := m.Reconcile(ctx); err != nil && ctx.Err() == nil {
				m.log.ErrorContext(ctx, "user library auto-heal failed; will retry", "root", m.root, "err", err)
			}
		}
	}
}

func (m *UserLibraryManager) scan(ctx context.Context, libraryID string) {
	if m.enqueueScan != nil {
		m.enqueueScan(ctx, libraryID)
	}
}

// checkUserLibraryRootReady refuses to create the root directory: with Docker
// bind mounts Docker creates and mounts the target before the process starts,
// so a missing root means a missing/unmounted mount rather than a folder to
// synthesize on the container overlay (which would make scanners see an empty
// library). Writability is probed with a dotfile (skipped by the watcher).
func checkUserLibraryRootReady(root string) error {
	info, err := os.Stat(root)
	if err != nil {
		return fmt.Errorf("user libraries root %s must already exist (configure its bind mount in compose): %w", root, err)
	}
	if !info.IsDir() {
		return fmt.Errorf("user libraries root %s is not a directory", root)
	}
	probe, err := os.CreateTemp(root, ".sonarly-write-probe-*")
	if err != nil {
		return fmt.Errorf("user libraries root %s is not writable by the runtime user: %w", root, err)
	}
	probeName := probe.Name()
	_ = probe.Close()
	_ = os.Remove(probeName)
	return nil
}

func safeUserDirSegment(id string) bool {
	return id != "" && id != "." && id != ".." && !strings.ContainsAny(id, "/\\\x00")
}

func pathStrictlyInside(parent, child string) bool {
	rel, err := filepath.Rel(parent, child)
	if err != nil || rel == "." || rel == ".." || filepath.IsAbs(rel) {
		return false
	}
	return !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func cleanAbsPath(p string) string {
	if abs, err := filepath.Abs(p); err == nil {
		return filepath.Clean(abs)
	}
	return filepath.Clean(p)
}

// validateNoOverlap forbids root from coinciding with or nesting inside any
// other library root. Inside root only direct child folders (<root>/<name>)
// may be library roots — direct siblings never overlap each other, and rows
// detached by a user deletion (owner_user_id = NULL) remain valid children.
func (m *UserLibraryManager) validateNoOverlap(ctx context.Context, q auth.Queries) error {
	rows, err := q.QueryContext(ctx, `SELECT path FROM libraries`)
	if err != nil {
		return fmt.Errorf("list library paths for overlap check: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return fmt.Errorf("scan library path: %w", err)
		}
		cp := cleanAbsPath(p)
		if cp == m.root {
			return fmt.Errorf("user libraries root %s must not equal an existing library path (%s)", m.root, cp)
		}
		if pathStrictlyInside(cp, m.root) {
			return fmt.Errorf("user libraries root %s must not be nested inside library root %s", m.root, cp)
		}
		if pathStrictlyInside(m.root, cp) {
			if filepath.Dir(cp) != m.root {
				return fmt.Errorf("library path %s nests deeper than a direct per-user folder inside root %s", cp, m.root)
			}
		}
	}
	return rows.Err()
}

func userLibraryDisplayName(username string) string {
	username = strings.TrimSpace(username)
	if username == "" {
		return "Personal library"
	}
	return username + "'s Library"
}

func userLibraryOrganizePattern(ctx context.Context, tx *sql.Tx) string {
	var pattern string
	if err := tx.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = 'organize_pattern'`).Scan(&pattern); err == nil && strings.TrimSpace(pattern) != "" {
		return pattern
	}
	return DefaultOrganizePattern
}
