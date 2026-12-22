package uploads_test

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func addUserLibraryFixture(t *testing.T, s *uploadServer, ownerID string) string {
	t.Helper()
	id := uuid.NewString()
	dir := t.TempDir()
	if _, err := s.db.Exec(
		`INSERT INTO libraries (id, name, path, owner_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
		id, ownerID+"'s Library", dir, ownerID); err != nil {
		t.Fatalf("insert user library: %v", err)
	}
	if _, err := s.db.Exec(`INSERT INTO user_libraries (user_id, library_id) VALUES (?, ?)`, ownerID, id); err != nil {
		t.Fatalf("grant owner library: %v", err)
	}
	return id
}

func TestOwnerUploadFlowAndIsolation(t *testing.T) {
	s := newUploadServer(t)
	admin := s.session(t, "user-admin", "root", true)
	alice := s.session(t, "user-alice", "alice", false)
	bob := s.session(t, "user-bob", "bob", false)
	_ = admin

	aliceLib := addUserLibraryFixture(t, s, "user-alice")
	bobLib := addUserLibraryFixture(t, s, "user-bob")
	sharedLib := addLibrary(t, s.db)
	// Alice is assigned the shared library for listening, but does not own it.
	if _, err := s.db.Exec(`INSERT INTO user_libraries (user_id, library_id) VALUES (?, ?)`, "user-alice", sharedLib); err != nil {
		t.Fatal(err)
	}

	// Shared assigned library and another user's private library cannot be upload targets.
	for _, target := range []string{sharedLib, bobLib} {
		rec := s.doJSON(t, http.MethodPost, "/api/upload/sessions", map[string]string{"libraryId": target}, alice)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("upload into non-owned library %s: want 404, got %d", target, rec.Code)
		}
	}

	sessionID := s.createSession(t, alice, aliceLib, "keep_file_replace_metadata")

	// Bob cannot read, write chunks to, or complete Alice's session.
	foreignCalls := []struct{ method, path string }{
		{http.MethodGet, "/api/upload/sessions/" + sessionID},
		{http.MethodPut, fmt.Sprintf("/api/upload/sessions/%s/files/f1/chunks/0", sessionID)},
	}
	for _, c := range foreignCalls {
		if rec := s.do(t, c.method, c.path, []byte("x"), bob); rec.Code != http.StatusNotFound {
			t.Fatalf("bob %s: want 404, got %d", c.path, rec.Code)
		}
	}
	if rec := s.doJSON(t, http.MethodPost, fmt.Sprintf("/api/upload/sessions/%s/files/f1/complete", sessionID),
		map[string]any{"totalChunks": 1, "relativePath": "x.mp3"}, bob); rec.Code != http.StatusNotFound {
		t.Fatalf("bob completeFile: want 404, got %d", rec.Code)
	}
	if rec := s.do(t, http.MethodPost, "/api/upload/sessions/"+sessionID+"/complete", nil, bob); rec.Code != http.StatusNotFound {
		t.Fatalf("bob completeSession: want 404, got %d", rec.Code)
	}

	// Non-music relative paths are rejected before reassembly.
	payload := []byte("0123456789")
	for _, badName := range []string{"notes.txt", "cover.jpg", "track.wav", ".hidden/song.mp3", "dir/.DS_Store"} {
		rec := s.do(t, http.MethodPut, fmt.Sprintf("/api/upload/sessions/%s/files/f1/chunks/0", sessionID), payload, alice)
		if rec.Code != http.StatusOK {
			t.Fatalf("chunk put: want 200, got %d: %s", rec.Code, rec.Body.String())
		}
		rec = s.doJSON(t, http.MethodPost, fmt.Sprintf("/api/upload/sessions/%s/files/f1/complete", sessionID),
			map[string]any{"totalChunks": 1, "relativePath": badName}, alice)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("non-music %q must answer 400, got %d: %s", badName, rec.Code, rec.Body.String())
		}
	}

	// Music file completes, moves into the library-specific ingest drop and enqueues ingest.
	rec := s.doJSON(t, http.MethodPost, fmt.Sprintf("/api/upload/sessions/%s/files/f1/complete", sessionID),
		map[string]any{"totalChunks": 1, "relativePath": "Artist/Album/01 - Track.mp3"}, alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("completeFile mp3: want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	rec = s.do(t, http.MethodPost, "/api/upload/sessions/"+sessionID+"/complete", nil, alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("completeSession: want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	movedFile := filepath.Join(s.ingestDir, aliceLib, "Artist", "Album", "01 - Track.mp3")
	if info, err := os.Stat(movedFile); err != nil || info.Size() != int64(len(payload)) {
		t.Fatalf("file did not land in library ingest drop: %v", err)
	}
	if got := countRows(t, s.db, `SELECT COUNT(1) FROM scan_jobs WHERE type = 'ingest' AND payload LIKE ?`, "%"+aliceLib+"%"); got != 1 {
		t.Fatalf("expected one ingest job targeting alice library, got %d", got)
	}
	// Repeating complete is idempotent-404.
	if rec := s.do(t, http.MethodPost, "/api/upload/sessions/"+sessionID+"/complete", nil, alice); rec.Code != http.StatusNotFound {
		t.Fatalf("second completeSession: want 404, got %d", rec.Code)
	}
}

func TestOwnerUploadQuota(t *testing.T) {
	s := newUploadServer(t)
	alice := s.session(t, "user-alice", "alice", false)
	aliceLib := addUserLibraryFixture(t, s, "user-alice")

	// 20-byte quota (decimal GB): 2e-8 GB * 1e9 B/GB = 20 bytes.
	if _, err := s.db.Exec(`UPDATE users SET storage_quota_gb = 2e-8 WHERE id = 'user-alice'`); err != nil {
		t.Fatal(err)
	}
	sessionID := s.createSession(t, alice, aliceLib, "skip")

	// 15-byte chunk fits.
	rec := s.do(t, http.MethodPut, fmt.Sprintf("/api/upload/sessions/%s/files/f1/chunks/0", sessionID), make([]byte, 15), alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("15B chunk under 20B quota: want 200, got %d", rec.Code)
	}
	// Re-PUT of the same chunk replaces it in place rather than double-counting.
	rec = s.do(t, http.MethodPut, fmt.Sprintf("/api/upload/sessions/%s/files/f1/chunks/0", sessionID), make([]byte, 15), alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("re-PUT same chunk must not double count: want 200, got %d", rec.Code)
	}
	// A second 10-byte file would exceed 20B (15+10=25 > 20) -> 413.
	rec = s.do(t, http.MethodPut, fmt.Sprintf("/api/upload/sessions/%s/files/f2/chunks/0", sessionID), make([]byte, 10), alice)
	if rec.Code != http.StatusRequestEntityTooLarge || !strings.Contains(rec.Body.String(), "storage quota exceeded") {
		t.Fatalf("over-quota chunk: want 413 storage quota exceeded, got %d: %s", rec.Code, rec.Body.String())
	}
	// Reassembly must not double count chunks vs reassembled copy.
	rec = s.doJSON(t, http.MethodPost, fmt.Sprintf("/api/upload/sessions/%s/files/f1/complete", sessionID),
		map[string]any{"totalChunks": 1, "relativePath": "a.mp3"}, alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("completeFile within quota: want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := s.do(t, http.MethodPost, "/api/upload/sessions/"+sessionID+"/complete", nil, alice); rec.Code != http.StatusOK {
		t.Fatalf("completeSession within quota: want 200, got %d", rec.Code)
	}

	// Existing file bytes in the library root consume the quota. Place a 25B
	// file in the library root with a 20B quota: even session creation is 413.
	if err := os.WriteFile(filepath.Join(s.dbDir(t, aliceLib), "existing.mp3"), make([]byte, 25), 0o644); err != nil {
		t.Fatal(err)
	}
	res := s.doJSON(t, http.MethodPost, "/api/upload/sessions", map[string]any{"libraryId": aliceLib}, alice)
	if res.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("session create when library already at quota: want 413, got %d", res.Code)
	}

	// 0 disables quota: unlimited even past the 20B boundary.
	if _, err := s.db.Exec(`UPDATE users SET storage_quota_gb = 0 WHERE id = 'user-alice'`); err != nil {
		t.Fatal(err)
	}
	s.createSession(t, alice, aliceLib, "")
}

func (s *uploadServer) dbDir(t *testing.T, libraryID string) string {
	t.Helper()
	var p string
	if err := s.db.QueryRow(`SELECT path FROM libraries WHERE id = ?`, libraryID).Scan(&p); err != nil {
		t.Fatal(err)
	}
	return p
}
