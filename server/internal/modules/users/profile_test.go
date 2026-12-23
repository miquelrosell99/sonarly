package users_test

import (
	"encoding/json"
	"net/http"
	"reflect"
	"testing"
)

func TestPatchProfileRoundTripAndMassAssignmentProtection(t *testing.T) {
	s := newTestServer(t)
	admin := s.setup(t, "root", adminPass)
	if rec := s.createUser(t, admin, map[string]any{
		"username": "alice", "password": alicePass, "isAdmin": false,
		"name": "Alice", "surname": "Smith", "email": "old@example.com",
		"maxBitrateKbps": 128, "storageQuotaGb": 5,
	}); rec.Code != http.StatusCreated {
		t.Fatalf("create user: %d %s", rec.Code, rec.Body.String())
	}
	alice := s.login(t, "alice", alicePass)

	s.db.Exec(`INSERT INTO libraries (id, name, path, created_at, updated_at) VALUES ('lib-1', 'Lib', '/lib', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`)
	var userID string
	if err := s.db.QueryRow(`SELECT id FROM users WHERE username = 'alice'`).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	s.db.Exec(`INSERT INTO user_libraries (user_id, library_id) VALUES (?, 'lib-1')`, userID)

	readProtected := func() map[string]any {
		t.Helper()
		m := map[string]any{}
		var isAdmin int
		var quota float64
		var maxBR any
		var format any
		var pwHash string
		var subEnc any
		var username string
		if err := s.db.QueryRow(`SELECT is_admin, storage_quota_gb, max_bitrate_kbps, transcode_format, password_hash, subsonic_password_encrypted, username FROM users WHERE id = ?`, userID).
			Scan(&isAdmin, &quota, &maxBR, &format, &pwHash, &subEnc, &username); err != nil {
			t.Fatal(err)
		}
		m["admin"], m["quota"], m["br"], m["fmt"], m["pw"], m["subenc"], m["username"] =
			isAdmin, quota, maxBR, format, pwHash, subEnc, username
		rows, err := s.db.Query(`SELECT library_id FROM user_libraries WHERE user_id = ? ORDER BY library_id`, userID)
		if err != nil {
			t.Fatal(err)
		}
		var libs []string
		for rows.Next() {
			var l string
			rows.Scan(&l)
			libs = append(libs, l)
		}
		rows.Close()
		m["libs"] = libs
		return m
	}
	beforeProtected := readProtected()

	// Mass assignment attempt: protected fields ride along with a valid name update.
	rec := s.do(t, http.MethodPatch, "/api/me", map[string]any{
		"name": "  Alice Prime  ", "isAdmin": true, "storageQuotaGB": 999, "storageQuotaGb": 999,
		"maxBitrateKbps": 999, "password": "brand-new-hacked-password", "transcodeFormat": "opus",
		"username": "root",
	}, alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("PATCH /api/me: want 200, got %d (%s)", rec.Code, rec.Body.String())
	}
	var body struct {
		User map[string]any `json:"user"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.User == nil || body.User["name"] != "Alice Prime" || body.User["id"] != userID || body.User["isAdmin"] != false {
		t.Fatalf("unexpected user payload: %v", body.User)
	}
	if got := readProtected(); !reflect.DeepEqual(beforeProtected, got) {
		t.Fatalf("protected user columns changed:\nbefore=%+v\nafter=%+v", beforeProtected, got)
	}
	// Original password still authenticates.
	_ = s.login(t, "alice", alicePass)

	// Omitted fields stay untouched: surname/email unchanged after patching name only.
	rec = s.do(t, http.MethodPatch, "/api/me", map[string]any{"name": "Solo"}, alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("partial patch: %d", rec.Code)
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	if body.User["name"] != "Solo" || body.User["surname"] != "Smith" || body.User["email"] != "old@example.com" {
		t.Fatalf("partial patch clobbered omitted fields: %v", body.User)
	}

	// Whitespace-only and null values clear to NULL (like optTrimmed).
	rec = s.do(t, http.MethodPatch, "/api/me", map[string]any{"surname": "   ", "email": nil}, alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("clear patch: %d", rec.Code)
	}
	body = struct {
		User map[string]any `json:"user"`
	}{}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	if _, hasSurname := body.User["surname"]; hasSurname {
		t.Fatalf("surname must be omitted/null after clearing: %v", body.User)
	}
	if _, hasEmail := body.User["email"]; hasEmail {
		t.Fatalf("email must be omitted/null after clearing: %v", body.User)
	}

	// Round-trip through GET /api/me matches the PATCH response shape.
	getRec := s.do(t, http.MethodGet, "/api/me", nil, alice)
	if getRec.Code != http.StatusOK || getRec.Body.String() != rec.Body.String() {
		t.Fatalf("GET /api/me mismatch: %d %s vs %s", getRec.Code, getRec.Body.String(), rec.Body.String())
	}
}

func TestPatchProfileRequiresAuthAndValidJSON(t *testing.T) {
	s := newTestServer(t)
	if rec := s.do(t, http.MethodPatch, "/api/me", map[string]any{"name": "Anon"}); rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous PATCH /api/me: want 401, got %d", rec.Code)
	}
	ck := s.setup(t, "root", adminPass)
	rec := s.do(t, http.MethodPatch, "/api/me", "not-json-object", ck)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("non-object JSON body must 400, got %d", rec.Code)
	}
}
