package libraries_test

import (
	"context"
	"database/sql"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/miquelrosell99/sonarly/server/internal/modules/libraries"
	"github.com/miquelrosell99/sonarly/server/internal/modules/users"
)

func newUserLibraryTestManager(s *server, root string, enqueued *[]string) (*libraries.UserLibraryManager, *users.Service) {
	manager := libraries.NewUserLibraryManager(s.db, root, nil, func(_ context.Context, libraryID string) {
		*enqueued = append(*enqueued, libraryID)
	})
	usersSvc := users.NewService(s.db, s.store, testSecret, root)
	usersSvc.SetUserLibraryHook(manager.UserCreateHook)
	return manager, usersSvc
}

func userIDByName(t *testing.T, db *sql.DB, username string) string {
	t.Helper()
	var id string
	if err := db.QueryRow(`SELECT id FROM users WHERE username = ?`, username).Scan(&id); err != nil {
		t.Fatalf("lookup user id for %s: %v", username, err)
	}
	return id
}

func TestUserLibraryProvisionHookAndAutoHeal(t *testing.T) {
	s := newServer(t)
	ctx := context.Background()
	root := t.TempDir()
	sharedDir := t.TempDir()
	s.createLibrary(t, "lib-shared", "Shared", sharedDir, true)

	var enqueued []string
	manager, usersSvc := newUserLibraryTestManager(s, root, &enqueued)

	if err := usersSvc.CreateUser(ctx, users.CreateInput{Username: "boss", Password: "password123", IsAdmin: true}); err != nil {
		t.Fatalf("create admin: %v", err)
	}
	var adminLibs int
	if err := s.db.QueryRow(`SELECT COUNT(1) FROM libraries WHERE owner_user_id IS NOT NULL`).Scan(&adminLibs); err != nil || adminLibs != 0 {
		t.Fatalf("admins must not get auto user libraries: count=%d err=%v", adminLibs, err)
	}

	if err := usersSvc.CreateUser(ctx, users.CreateInput{Username: "alice", Password: "password123"}); err != nil {
		t.Fatalf("create alice: %v", err)
	}
	aliceID := userIDByName(t, s.db, "alice")
	aliceDir := filepath.Join(root, aliceID)
	if info, err := os.Stat(aliceDir); err != nil || !info.IsDir() {
		t.Fatalf("alice folder not created: %v", err)
	}

	var libID, name string
	var isDefault int
	if err := s.db.QueryRow(`SELECT id, name, is_default FROM libraries WHERE owner_user_id = ?`, aliceID).Scan(&libID, &name, &isDefault); err != nil {
		t.Fatalf("alice library row: %v", err)
	}
	if name != "alice's Library" || isDefault != 0 {
		t.Fatalf("unexpected user library fields: name=%q default=%d", name, isDefault)
	}
	if len(enqueued) != 1 || enqueued[0] != libID {
		t.Fatalf("user creation must enqueue a targeted scan post-commit: %v", enqueued)
	}

	scope, err := libraries.GetScope(ctx, s.db, aliceID, false)
	if err != nil || len(scope.IDs) != 1 || scope.IDs[0] != libID {
		t.Fatalf("alice scope should be only her private library: %+v err=%v", scope, err)
	}

	// Custom name and extra shared grants survive reconcile; missing owner grant
	// and a deleted folder are auto-healed, with a scan enqueued for the folder.
	customName := "Alice Private"
	if _, err := libraries.Update(ctx, s.db, libID, libraries.UpdateInput{Name: &customName}); err != nil {
		t.Fatalf("rename library: %v", err)
	}
	if err := libraries.AssignToUser(ctx, s.db, aliceID, []string{"lib-shared"}); err != nil {
		t.Fatal(err)
	}
	if err := libraries.RemoveFromUser(ctx, s.db, aliceID, libID); err != nil {
		t.Fatal(err)
	}
	if err := os.RemoveAll(aliceDir); err != nil {
		t.Fatal(err)
	}
	enqueued = nil
	if err := manager.Reconcile(ctx); err != nil {
		t.Fatalf("reconcile: %v", err)
	}
	if info, err := os.Stat(aliceDir); err != nil || !info.IsDir() {
		t.Fatalf("auto-heal did not recreate folder: %v", err)
	}
	var gotName string
	if err := s.db.QueryRow(`SELECT name FROM libraries WHERE id = ?`, libID).Scan(&gotName); err != nil || gotName != customName {
		t.Fatalf("auto-heal overwrote custom name: %q err=%v", gotName, err)
	}
	scope, err = libraries.GetScope(ctx, s.db, aliceID, false)
	if err != nil || len(scope.IDs) != 2 {
		t.Fatalf("owner grant missing or extra grant dropped: %+v err=%v", scope, err)
	}
	hasLib := map[string]bool{}
	for _, id := range scope.IDs {
		hasLib[id] = true
	}
	if !hasLib[libID] || !hasLib["lib-shared"] {
		t.Fatalf("unexpected scope IDs: %v", scope.IDs)
	}
	if len(enqueued) != 1 || enqueued[0] != libID {
		t.Fatalf("recreated folder should enqueue one targeted scan: %v", enqueued)
	}

	enqueued = nil
	if err := manager.Reconcile(ctx); err != nil {
		t.Fatalf("second reconcile: %v", err)
	}
	if len(enqueued) != 0 {
		t.Fatalf("healthy reconcile must not enqueue scans: %v", enqueued)
	}

	// Picker exposes isUserLibrary, never host paths; another regular user
	// without a grant cannot see alice's library at all.
	bobCookie := s.session(t, "u-bob", "bob", false)
	rec := s.do(t, http.MethodGet, "/api/libraries", nil, bobCookie)
	if rec.Code != http.StatusOK {
		t.Fatalf("bob picker status: %d", rec.Code)
	}
	for _, item := range decode(t, rec)["libraries"].([]any) {
		if item.(map[string]any)["id"] == libID {
			t.Fatal("bob's picker leaked alice's private library")
		}
	}
	aliceCookie := s.session(t, aliceID, "alice", false)
	rec = s.do(t, http.MethodGet, "/api/libraries", nil, aliceCookie)
	foundPrivate := false
	for _, item := range decode(t, rec)["libraries"].([]any) {
		entry := item.(map[string]any)
		if _, ok := entry["path"]; ok {
			t.Fatal("picker leaked path")
		}
		if entry["id"] == libID {
			foundPrivate = true
			if entry["isUserLibrary"] != true {
				t.Fatalf("isUserLibrary flag missing: %v", entry)
			}
		}
	}
	if !foundPrivate {
		t.Fatal("alice picker missing her user library")
	}
}

func TestUserLibraryNeverCreatesMissingRoot(t *testing.T) {
	s := newServer(t)
	ctx := context.Background()
	missingRoot := filepath.Join(t.TempDir(), "unmounted")
	if _, err := s.db.Exec(`INSERT INTO users (id, username, password_hash, is_admin) VALUES ('u-existing', 'existing', 'x', 0)`); err != nil {
		t.Fatal(err)
	}
	var enqueued []string
	manager, usersSvc := newUserLibraryTestManager(s, missingRoot, &enqueued)

	if err := manager.Reconcile(ctx); err == nil {
		t.Fatal("reconcile must fail when root is missing rather than creating it")
	}
	if _, err := os.Stat(missingRoot); !os.IsNotExist(err) {
		t.Fatalf("missing root was created on container filesystem: %v", err)
	}

	if err := usersSvc.CreateUser(ctx, users.CreateInput{Username: "newuser", Password: "password123"}); err == nil {
		t.Fatal("user creation must fail cleanly when user library root is missing")
	}
	if got := countUsersNamed(t, s.db, "newuser"); got != 0 {
		t.Fatalf("failed provisioning left a committed user row: %d", got)
	}
	if _, err := os.Stat(missingRoot); !os.IsNotExist(err) {
		t.Fatalf("user creation hook created missing root: %v", err)
	}
}

func TestUserLibraryOverlapRejected(t *testing.T) {
	s := newServer(t)
	ctx := context.Background()
	base := t.TempDir()
	outerLib := filepath.Join(base, "outer")
	if err := os.MkdirAll(outerLib, 0o755); err != nil {
		t.Fatal(err)
	}
	s.createLibrary(t, "lib-outer", "Outer", outerLib, true)
	if _, err := s.db.Exec(`INSERT INTO users (id, username, password_hash, is_admin) VALUES ('u1', 'u1name', 'x', 0)`); err != nil {
		t.Fatal(err)
	}

	nestedRoot := filepath.Join(outerLib, "user-libs")
	if err := os.MkdirAll(nestedRoot, 0o750); err != nil {
		t.Fatal(err)
	}
	manager := libraries.NewUserLibraryManager(s.db, nestedRoot, nil, nil)
	if err := manager.Reconcile(ctx); err == nil {
		t.Fatal("root nested inside another library must be rejected")
	}
	if _, err := os.Stat(filepath.Join(nestedRoot, "u1")); !os.IsNotExist(err) {
		t.Fatalf("overlap reconcile created user folder: %v", err)
	}

	// A deeper-than-child path inside root is rejected too (while detached
	// direct-child libraries from deleted accounts are allowed).
	cleanRoot := filepath.Join(base, "user-libs")
	if err := os.MkdirAll(cleanRoot, 0o750); err != nil {
		t.Fatal(err)
	}
	s.createLibrary(t, "lib-inside", "Inside", filepath.Join(cleanRoot, "manual", "deeper"), false)
	manager2 := libraries.NewUserLibraryManager(s.db, cleanRoot, nil, nil)
	if err := manager2.Reconcile(ctx); err == nil {
		t.Fatal("nested non-child library path inside user libraries root must be rejected")
	}
}

func TestUserLibraryAdminGuardsAndLifecycle(t *testing.T) {
	s := newServer(t)
	ctx := context.Background()
	root := t.TempDir()
	otherDir := t.TempDir()
	s.createLibrary(t, "lib-other", "Z-normal", otherDir, true)

	var enqueued []string
	manager, usersSvc := newUserLibraryTestManager(s, root, &enqueued)
	if err := manager.Reconcile(ctx); err != nil {
		t.Fatalf("boot reconcile: %v", err)
	}
	if err := usersSvc.CreateUser(ctx, users.CreateInput{Username: "carol", Password: "password123"}); err != nil {
		t.Fatal(err)
	}
	carolID := userIDByName(t, s.db, "carol")
	var libID string
	if err := s.db.QueryRow(`SELECT id FROM libraries WHERE owner_user_id = ?`, carolID).Scan(&libID); err != nil {
		t.Fatal(err)
	}

	adminCookie := s.session(t, "u-admin", "admin", true)
	newPath := filepath.Join(root, "renamed")
	if rec := s.do(t, http.MethodPut, "/api/admin/libraries/"+libID, map[string]any{"path": newPath}, adminCookie); rec.Code != http.StatusBadRequest {
		t.Fatalf("path change on user library must be 400, got %d", rec.Code)
	}
	if rec := s.do(t, http.MethodPut, "/api/admin/libraries/"+libID, map[string]any{"isDefault": true}, adminCookie); rec.Code != http.StatusBadRequest {
		t.Fatalf("isDefault on user library must be 400, got %d", rec.Code)
	}
	// Unchanged path + isDefault=false in the normal edit form still succeed.
	if rec := s.do(t, http.MethodPut, "/api/admin/libraries/"+libID, map[string]any{"name": "Carol Music", "path": filepath.Join(root, carolID), "isDefault": false}, adminCookie); rec.Code != http.StatusOK {
		t.Fatalf("valid user library rename failed: %d %s", rec.Code, rec.Body.String())
	}

	// Deleting the default promotes the other NON-managed library, never carol's.
	if deleted, err := libraries.Delete(ctx, s.db, "lib-other"); err != nil || !deleted {
		t.Fatalf("delete default: %v", err)
	}
	var defaultCount int
	if err := s.db.QueryRow(`SELECT COUNT(1) FROM libraries WHERE is_default = 1`).Scan(&defaultCount); err != nil || defaultCount != 0 {
		t.Fatalf("managed user library must not be promoted to default: count=%d err=%v", defaultCount, err)
	}

	// Deleting the account detaches owner_user_id (SET NULL), revokes grants,
	// and preserves the folder on disk. Re-reconcile does NOT recreate a grant.
	aliceCarolDir := filepath.Join(root, carolID)
	if err := os.MkdirAll(aliceCarolDir, 0o750); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`DELETE FROM users WHERE id = ?`, carolID); err != nil {
		t.Fatal(err)
	}
	var owner sql.NullString
	if err := s.db.QueryRow(`SELECT owner_user_id FROM libraries WHERE id = ?`, libID).Scan(&owner); err != nil || owner.Valid {
		t.Fatalf("owner_user_id should be NULL after user delete: %+v err=%v", owner, err)
	}
	if got := countRowsWhere(t, s.db, `SELECT COUNT(1) FROM user_libraries WHERE library_id = ?`, libID); got != 0 {
		t.Fatalf("user_libraries rows must cascade on user delete: %d", got)
	}
	if _, err := os.Stat(aliceCarolDir); err != nil {
		t.Fatalf("folder must survive account deletion: %v", err)
	}
	if err := manager.Reconcile(ctx); err != nil {
		t.Fatal(err)
	}
	if got := countRowsWhere(t, s.db, `SELECT COUNT(1) FROM user_libraries WHERE library_id = ?`, libID); got != 0 {
		t.Fatalf("reconcile must not re-grant a deleted user's library: %d", got)
	}

}

func countUsersNamed(t *testing.T, db *sql.DB, username string) int {
	t.Helper()
	var n int
	if err := db.QueryRow(`SELECT COUNT(1) FROM users WHERE username = ?`, username).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func countRowsWhere(t *testing.T, db *sql.DB, query string, args ...any) int {
	t.Helper()
	var n int
	if err := db.QueryRow(query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}
