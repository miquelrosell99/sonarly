package users_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/miquelrosell99/sonarly/server/internal/db"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
	"github.com/miquelrosell99/sonarly/server/internal/modules/users"
)

func TestSetupUserLibraryHookRunsInsideTxAndCallbackAfterCommit(t *testing.T) {
	database, err := db.OpenInMemory(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	store := auth.NewStore(database)
	svc := users.NewService(database, store, secret, t.TempDir())

	var callbackRan bool
	var callbackErr error
	var committedUsers, committedLibs int
	svc.SetUserLibraryHook(func(ctx context.Context, tx *sql.Tx, userID, username string, isAdmin bool) (func(), error) {
		if !isAdmin {
			return nil, errors.New("setup hook expected admin")
		}
		// User insert must be visible inside the transaction (uncommitted).
		var inTxUsers int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(1) FROM users WHERE id = ?`, userID).Scan(&inTxUsers); err != nil || inTxUsers != 1 {
			return nil, errors.New("hook called outside user transaction")
		}
		libID := "lib-setup-admin"
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO libraries (id, name, path, is_default, owner_user_id, created_at, updated_at)
			 VALUES (?, ?, ?, 0, ?, datetime('now'), datetime('now'))`,
			libID, username+"'s Library", filepath.Join("/ul", userID), userID); err != nil {
			return nil, err
		}
		return func() {
			callbackRan = true
			// With MaxOpenConns(1), querying database outside the tx only
			// completes once the write tx has committed. A bounded context
			// turns a regression (callback before commit) into a test failure
			// instead of a deadlock.
			qctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			if err := database.QueryRowContext(qctx, `SELECT COUNT(1) FROM users WHERE id = ?`, userID).Scan(&committedUsers); err != nil {
				callbackErr = err
				return
			}
			err := database.QueryRowContext(qctx, `SELECT COUNT(1) FROM libraries WHERE id = ? AND owner_user_id = ?`, libID, userID).Scan(&committedLibs)
			if err != nil {
				callbackErr = err
			}
		}, nil
	})

	u, err := svc.Setup(context.Background(), users.SetupInput{Username: "firstadmin", Password: "password123"})
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}
	if !callbackRan || callbackErr != nil || committedUsers != 1 || committedLibs != 1 {
		t.Fatalf("post-commit callback: ran=%v err=%v users=%d libs=%d", callbackRan, callbackErr, committedUsers, committedLibs)
	}
	if u.ID == "" || !u.IsAdmin {
		t.Fatalf("unexpected setup user: %+v", u)
	}
}

func TestSetupRollsBackUserWhenUserLibraryHookFails(t *testing.T) {
	database, err := db.OpenInMemory(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	svc := users.NewService(database, auth.NewStore(database), secret, t.TempDir())

	callbackRan := false
	svc.SetUserLibraryHook(func(ctx context.Context, tx *sql.Tx, userID, username string, _ bool) (func(), error) {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO libraries (id, name, path, is_default, owner_user_id, created_at, updated_at)
			 VALUES ('lib-partial', ?, ?, 0, ?, datetime('now'), datetime('now'))`,
			username+"'s Library", filepath.Join("/ul", userID), userID); err != nil {
			return nil, err
		}
		return func() { callbackRan = true }, errors.New("simulated provisioning failure")
	})

	if _, err := svc.Setup(context.Background(), users.SetupInput{Username: "failadmin", Password: "password123"}); err == nil {
		t.Fatal("Setup must fail when user library hook fails")
	}
	if callbackRan {
		t.Fatal("afterCommit callback ran on rolled-back setup")
	}
	for table, want := range map[string]int{"users": 0, "libraries": 0} {
		var n int
		if err := database.QueryRow(`SELECT COUNT(1) FROM ` + table).Scan(&n); err != nil || n != want {
			t.Fatalf("%s count after rollback = %d (err=%v), want %d", table, n, err, want)
		}
	}
	needed, err := svc.SetupNeeded(context.Background())
	if err != nil || !needed {
		t.Fatalf("zero-user setup gate should still be open after rollback: needed=%v err=%v", needed, err)
	}
}

func TestCreateAdminSignupAndPromotePersonalLibraries(t *testing.T) {
	database, err := db.OpenInMemory(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	store := auth.NewStore(database)
	svc := users.NewService(database, store, secret, t.TempDir())
	root := t.TempDir()

	// enqueueScan queries the committed library row — proves post-commit enqueue
	// and that the scan targets a committed row.
	scanTargets := []string{}
	var scanRowMissing bool
	manager := library.NewUserLibraryManager(database, root, nil, func(ctx context.Context, libraryID string) {
		scanTargets = append(scanTargets, libraryID)
		var one int
		if err := database.QueryRow(`SELECT 1 FROM libraries WHERE id = ?`, libraryID).Scan(&one); err != nil {
			scanRowMissing = true
		}
	})
	svc.SetUserLibraryHook(manager.UserCreateHook)

	if err := svc.CreateUser(context.Background(), users.CreateInput{Username: "createdadmin", Password: "password123", IsAdmin: true}); err != nil {
		t.Fatalf("CreateUser admin: %v", err)
	}
	var adminID string
	if err := database.QueryRow(`SELECT id FROM users WHERE username = 'createdadmin'`).Scan(&adminID); err != nil {
		t.Fatal(err)
	}
	var adminLibID string
	if err := database.QueryRow(`SELECT id FROM libraries WHERE owner_user_id = ?`, adminID).Scan(&adminLibID); err != nil {
		t.Fatalf("admin personal library missing after CreateUser: %v", err)
	}
	if len(scanTargets) != 1 || scanTargets[0] != adminLibID || scanRowMissing {
		t.Fatalf("admin scan targets = %v (rowMissing=%v), want committed admin lib", scanTargets, scanRowMissing)
	}

	// Public signup routes through CreateUser with the hook attached.
	mw := auth.NewMiddleware(store, database, secret, false)
	h := users.NewHandler(svc, store, mw, secret, false, true)
	r := chi.NewRouter()
	h.Routes(r)
	body, _ := json.Marshal(map[string]any{"username": "signupuser", "password": "password123"})
	req := httptest.NewRequest(http.MethodPost, "/api/signup", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK && rec.Code != http.StatusCreated {
		t.Fatalf("signup status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var signupID, signupLibID string
	if err := database.QueryRow(`SELECT id FROM users WHERE username = 'signupuser'`).Scan(&signupID); err != nil {
		t.Fatal(err)
	}
	if err := database.QueryRow(`SELECT id FROM libraries WHERE owner_user_id = ?`, signupID).Scan(&signupLibID); err != nil {
		t.Fatalf("signup personal library missing: %v", err)
	}

	// Promote non-admin -> admin keeps the SAME personal library (no duplicate).
	promote := true
	if err := svc.UpdateUser(context.Background(), signupID, users.AdminUpdateInput{IsAdmin: &promote}); err != nil {
		t.Fatalf("promote to admin: %v", err)
	}
	var libAfterPromote string
	var ownedCount int
	if err := database.QueryRow(`SELECT id, COUNT(*) FROM libraries WHERE owner_user_id = ? GROUP BY id`, signupID).Scan(&libAfterPromote, &ownedCount); err != nil {
		t.Fatalf("library after promote: %v", err)
	}
	if libAfterPromote != signupLibID || ownedCount != 1 {
		t.Fatalf("promote changed personal library: got %q count=%d, want %q count=1", libAfterPromote, ownedCount, signupLibID)
	}
	if err := manager.Reconcile(context.Background()); err != nil {
		t.Fatalf("reconcile after promote: %v", err)
	}
	var totalOwned int
	if err := database.QueryRow(`SELECT COUNT(*) FROM libraries WHERE owner_user_id = ?`, signupID).Scan(&totalOwned); err != nil || totalOwned != 1 {
		t.Fatalf("reconcile after promote created duplicate: count=%d err=%v", totalOwned, err)
	}

	// Demote admin -> non-admin also keeps the personal library (adminID keeps last-admin safe).
	demote := false
	if err := svc.UpdateUser(context.Background(), signupID, users.AdminUpdateInput{IsAdmin: &demote}); err != nil {
		t.Fatalf("demote: %v", err)
	}
	var libAfterDemote string
	if err := database.QueryRow(`SELECT id FROM libraries WHERE owner_user_id = ?`, signupID).Scan(&libAfterDemote); err != nil || libAfterDemote != signupLibID {
		t.Fatalf("demote lost personal library: %q err=%v", libAfterDemote, err)
	}
}
