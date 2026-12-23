package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/miquelrosell99/sonarly/server/internal/config"
	"github.com/miquelrosell99/sonarly/server/internal/db"
	"github.com/miquelrosell99/sonarly/server/internal/httpserver"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

// End-to-end through the production mountRoutes registry: admin creates two
// regular users over HTTP, each gets a UUID-named private folder and library
// grant, and neither can list or fetch the other's private songs.
func TestUserLibrariesEndToEnd(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	userLibsRoot := filepath.Join(dir, "user-libs")
	if err := os.MkdirAll(userLibsRoot, 0o750); err != nil {
		t.Fatal(err)
	}
	database, err := db.Open(ctx, filepath.Join(dir, "sonarly.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer database.Close()
	if err := db.Migrate(ctx, database); err != nil {
		t.Fatalf("migrate db: %v", err)
	}

	cfg := config.Config{
		DataDir:              filepath.Join(dir, "data"),
		LibraryPath:          filepath.Join(dir, "library"),
		UserLibrariesPath:    userLibsRoot,
		IngestPath:           filepath.Join(dir, "ingest"),
		SessionSecret:        "0123456789abcdef0123456789abcdef",
		TranscodeConcurrency: 1,
		FFmpegPath:           "ffmpeg",
	}
	srv := httpserver.New(cfg, discardLogger())
	mounted, err := mountRoutes(ctx, srv, database, cfg, discardLogger())
	if err != nil {
		t.Fatalf("mountRoutes: %v", err)
	}

	store := auth.NewStore(database)
	if _, err := database.Exec(`INSERT INTO users (id, username, password_hash, is_admin) VALUES ('u-admin-root', 'rootadmin', 'x', 1)`); err != nil {
		t.Fatal(err)
	}
	adminCookie := sessionCookieFor(t, ctx, store, "u-admin-root", "rootadmin", true)
	call := func(method, path string, body any, cookie *http.Cookie) *httptest.ResponseRecorder {
		t.Helper()
		var raw []byte
		if body != nil {
			raw, _ = json.Marshal(body)
		}
		req := httptest.NewRequest(method, path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(cookie)
		rec := httptest.NewRecorder()
		srv.Router().ServeHTTP(rec, req)
		return rec
	}

	for _, name := range []string{"alice", "bob"} {
		rec := call(http.MethodPost, "/api/admin/users", map[string]any{"username": name, "password": "password123"}, adminCookie)
		if rec.Code != http.StatusCreated {
			t.Fatalf("create %s: status %d body %s", name, rec.Code, rec.Body.String())
		}
	}

	userIDOf := func(name string) string {
		var id string
		if err := database.QueryRow(`SELECT id FROM users WHERE username = ?`, name).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	aliceID, bobID := userIDOf("alice"), userIDOf("bob")
	aliceCookie := sessionCookieFor(t, ctx, store, aliceID, "alice", false)
	bobCookie := sessionCookieFor(t, ctx, store, bobID, "bob", false)

	var aliceLibID, bobLibID string
	if err := database.QueryRow(`SELECT id FROM libraries WHERE owner_user_id = ?`, aliceID).Scan(&aliceLibID); err != nil {
		t.Fatal(err)
	}
	if err := database.QueryRow(`SELECT id FROM libraries WHERE owner_user_id = ?`, bobID).Scan(&bobLibID); err != nil {
		t.Fatal(err)
	}
	aliceDir := filepath.Join(userLibsRoot, aliceID)
	if _, err := os.Stat(aliceDir); err != nil {
		t.Fatalf("alice folder missing: %v", err)
	}
	var queuedScans int
	if err := database.QueryRow(`SELECT COUNT(1) FROM scan_jobs WHERE type = 'scan'`).Scan(&queuedScans); err != nil || queuedScans == 0 {
		t.Fatalf("expected user library scans queued, count=%d err=%v", queuedScans, err)
	}

	if _, err := database.Exec(
		`INSERT INTO songs (id, file_path, title, mtime, checksum, active, library_id, explicit)
		 VALUES ('s-alice-secret', ?, 'Alice Secret Song', 1, 'chk-alice', 1, ?, 0)`,
		filepath.Join(aliceDir, "secret.mp3"), aliceLibID); err != nil {
		t.Fatalf("insert private song: %v", err)
	}

	assertSongVisibility := func(cookie *http.Cookie, wantCount int, wantDetailStatus int) {
		t.Helper()
		rec := call(http.MethodGet, "/api/songs", nil, cookie)
		if rec.Code != http.StatusOK {
			t.Fatalf("list songs status %d", rec.Code)
		}
		var payload struct {
			Songs []map[string]any `json:"songs"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
			t.Fatalf("decode songs: %v (%s)", err, rec.Body.String())
		}
		if len(payload.Songs) != wantCount {
			t.Fatalf("song count = %d, want %d (body %s)", len(payload.Songs), wantCount, rec.Body.String())
		}
		detail := call(http.MethodGet, "/api/songs/s-alice-secret", nil, cookie)
		if detail.Code != wantDetailStatus {
			t.Fatalf("song detail status = %d, want %d", detail.Code, wantDetailStatus)
		}
	}

	assertSongVisibility(aliceCookie, 1, http.StatusOK)
	assertSongVisibility(bobCookie, 0, http.StatusNotFound)

	bobPicker := call(http.MethodGet, "/api/libraries", nil, bobCookie)
	var picker struct {
		Libraries []map[string]any `json:"libraries"`
	}
	if err := json.Unmarshal(bobPicker.Body.Bytes(), &picker); err != nil {
		t.Fatal(err)
	}
	if len(picker.Libraries) != 1 || picker.Libraries[0]["id"] != bobLibID || picker.Libraries[0]["isUserLibrary"] != true {
		t.Fatalf("bob picker should contain only his private library: %+v", picker.Libraries)
	}
	if _, exists := picker.Libraries[0]["path"]; exists {
		t.Fatal("picker DTO must not expose paths")
	}

	// Auto-heal recreates a deleted folder and keeps owner access intact.
	if err := os.RemoveAll(aliceDir); err != nil {
		t.Fatal(err)
	}
	if err := mounted.userLibraryManager.Reconcile(ctx); err != nil {
		t.Fatalf("reconcile after folder deletion: %v", err)
	}
	if info, err := os.Stat(aliceDir); err != nil || !info.IsDir() {
		t.Fatalf("auto-heal did not recreate alice folder: %v", err)
	}
	var ownerGrant int
	if err := database.QueryRow(`SELECT COUNT(1) FROM user_libraries WHERE user_id = ? AND library_id = ?`, aliceID, aliceLibID).Scan(&ownerGrant); err != nil || ownerGrant != 1 {
		t.Fatalf("owner grant missing after auto-heal: %d err=%v", ownerGrant, err)
	}

	// Pre-existing admin without a personal library gets backfilled by Reconcile,
	// and the picker never shows other users' personal libraries to admin or user.
	if err := mounted.userLibraryManager.Reconcile(ctx); err != nil {
		t.Fatalf("reconcile for admin backfill: %v", err)
	}
	var adminLibID string
	if err := database.QueryRow(`SELECT id FROM libraries WHERE owner_user_id = 'u-admin-root'`).Scan(&adminLibID); err != nil {
		t.Fatalf("admin personal library missing after reconcile: %v", err)
	}
	pickerIDs := func(cookie *http.Cookie) map[string]bool {
		rec := call(http.MethodGet, "/api/libraries", nil, cookie)
		if rec.Code != http.StatusOK {
			t.Fatalf("picker status: %d", rec.Code)
		}
		var payload struct {
			Libraries []struct {
				ID string `json:"id"`
			} `json:"libraries"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
			t.Fatal(err)
		}
		out := map[string]bool{}
		for _, l := range payload.Libraries {
			out[l.ID] = true
		}
		return out
	}
	adminIDs := pickerIDs(adminCookie)
	if !adminIDs[adminLibID] || adminIDs[aliceLibID] || adminIDs[bobLibID] {
		t.Fatalf("admin picker = %v, want own admin library %s and neither alice nor bob", adminIDs, adminLibID)
	}
	bobIDs := pickerIDs(bobCookie)
	if !bobIDs[bobLibID] || bobIDs[adminLibID] || bobIDs[aliceLibID] {
		t.Fatalf("bob picker leaked another personal library: %v", bobIDs)
	}
}

func sessionCookieFor(t *testing.T, ctx context.Context, store *auth.Store, userID, username string, isAdmin bool) *http.Cookie {
	t.Helper()
	sid := auth.NewSID()
	if err := store.Create(ctx, sid, auth.Session{UserID: userID, Username: username, IsAdmin: isAdmin}); err != nil {
		t.Fatalf("create session: %v", err)
	}
	rec := httptest.NewRecorder()
	auth.WriteSessionCookie(rec, "0123456789abcdef0123456789abcdef", false, sid)
	return rec.Result().Cookies()[0]
}
