package interactions_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

const adminUserID = "admin-1"

func (s *testServer) seedFullScopeFixture(t *testing.T) {
	t.Helper()
	s.seedUser(t, userID, "alice")
	s.seedUser(t, "owner-2", "bob")
	s.exec(t, `INSERT INTO users (id, username, password_hash, is_admin, created_at) VALUES (?, 'root', 'x', 1, '2026-01-01T00:00:00.000Z')`, adminUserID)

	s.exec(t, `INSERT INTO libraries (id, name, path, created_at, updated_at) VALUES
		('lib-a', 'A', '/a', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
		('lib-b', 'B', '/b', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`)
	s.exec(t, `INSERT INTO user_libraries (user_id, library_id) VALUES (?, 'lib-a')`, userID)

	s.exec(t, `INSERT INTO artists (id, name, active) VALUES
		('ar-a', 'Artist A', 1), ('ar-b', 'Artist B', 1), ('ar-null', 'Artist Null', 1),
		('ar-inact', 'Artist Inactive', 0)`)
	s.exec(t, `INSERT INTO albums (id, name, artist_id, active) VALUES
		('al-a', 'Album A', 'ar-a', 1), ('al-b', 'Album B', 'ar-b', 1),
		('al-null', 'Album Null', 'ar-null', 1), ('al-inact', 'Album Inactive', 'ar-inact', 0)`)
	s.exec(t, `INSERT INTO songs (id, title, file_path, mtime, checksum, active, library_id, album_id, artist_id) VALUES
		('s-a', 'A', '/a.mp3', 0, 'sa', 1, 'lib-a', 'al-a', 'ar-a'),
		('s-b', 'B', '/b.mp3', 0, 'sb', 1, 'lib-b', 'al-b', 'ar-b'),
		('s-null', 'Null', '/null.mp3', 0, 'sn', 1, NULL, 'al-null', 'ar-null'),
		('s-inact', 'Inactive', '/inact.mp3', 0, 'si', 0, 'lib-a', NULL, NULL)`)

	s.exec(t, `INSERT INTO playlists (id, name, owner_id, visibility, share_token) VALUES
		('pl-private', 'Private', 'owner-2', 'private', NULL),
		('pl-public', 'Public', 'owner-2', 'public', NULL),
		('pl-shared', 'Shared', 'owner-2', 'private', NULL),
		('pl-link', 'Link', 'owner-2', 'link', 'secret-token'),
		('pl-owned', 'Owned', ?, 'private', NULL)`, userID)
	s.exec(t, `INSERT INTO playlist_shares (playlist_id, user_id, can_edit) VALUES ('pl-shared', ?, 0)`, userID)

	// Baseline: admin already rated s-a so average_rating is non-NULL (4.5).
	s.exec(t, `INSERT INTO user_songs (user_id, song_id, rating, starred) VALUES (?, 's-a', 4.5, 1)`, adminUserID)
	s.exec(t, `UPDATE songs SET average_rating = 4.5 WHERE id = 's-a'`)
}

func (s *testServer) roleCookie(t *testing.T, id, username string, isAdmin bool) *http.Cookie {
	t.Helper()
	if err := s.store.Create(context.Background(), "sid-"+id, auth.Session{UserID: id, Username: username, IsAdmin: isAdmin}); err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	auth.WriteSessionCookie(rec, secret, false, "sid-"+id)
	return rec.Result().Cookies()[0]
}

type junctionSnapshot struct {
	rows     map[string][]map[string]any
	averages map[string]any
}

func (s *testServer) snapshotState(t *testing.T) junctionSnapshot {
	t.Helper()
	out := junctionSnapshot{rows: map[string][]map[string]any{}, averages: map[string]any{}}
	for _, table := range []string{"user_songs", "user_albums", "user_artists", "user_playlists"} {
		rows, err := s.db.Query(`SELECT * FROM ` + table)
		if err != nil {
			t.Fatal(err)
		}
		cols, _ := rows.Columns()
		var list []map[string]any
		for rows.Next() {
			vals := make([]any, len(cols))
			ptrs := make([]any, len(cols))
			for i := range vals {
				ptrs[i] = &vals[i]
			}
			if err := rows.Scan(ptrs...); err != nil {
				rows.Close()
				t.Fatal(err)
			}
			m := map[string]any{}
			for i, c := range cols {
				m[c] = vals[i]
			}
			list = append(list, m)
		}
		rows.Close()
		out.rows[table] = list
	}
	rows, err := s.db.Query(`SELECT id, average_rating FROM songs ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var id string
		var avg any
		if err := rows.Scan(&id, &avg); err != nil {
			rows.Close()
			t.Fatal(err)
		}
		out.averages[id] = avg
	}
	rows.Close()
	return out
}

func TestNativeInteractionAuthorizationMatrix(t *testing.T) {
	s := newTestServer(t)
	s.seedFullScopeFixture(t)
	alice := s.roleCookie(t, userID, "alice", false)
	admin := s.roleCookie(t, adminUserID, "root", true)

	type target struct {
		key string
		id  string
	}
	allowedForAlice := []target{
		{"songId", "s-a"}, {"albumId", "al-a"}, {"artistId", "ar-a"},
		{"playlistId", "pl-public"}, {"playlistId", "pl-shared"}, {"playlistId", "pl-owned"},
	}
	deniedForAlice := []target{
		{"songId", "s-b"}, {"albumId", "al-b"}, {"artistId", "ar-b"},
		{"songId", "s-null"}, {"albumId", "al-null"}, {"artistId", "ar-null"},
		{"songId", "s-inact"}, {"albumId", "al-inact"}, {"artistId", "ar-inact"},
		{"songId", "s-missing"}, {"albumId", "al-missing"}, {"artistId", "ar-missing"},
		{"playlistId", "pl-private"}, {"playlistId", "pl-link"}, {"playlistId", "pl-missing"},
	}

	for _, path := range []string{"/api/favorites", "/api/ratings"} {
		for _, tc := range deniedForAlice {
			before := s.snapshotState(t)
			body := map[string]any{tc.key: tc.id}
			if path == "/api/favorites" {
				body["starred"] = true
			} else {
				body["rating"] = 5.0
			}
			rec := s.do(t, http.MethodPost, path, body, alice)
			if rec.Code != http.StatusNotFound {
				t.Fatalf("alice %s %v: want 404, got %d (%s)", path, tc, rec.Code, rec.Body.String())
			}
			if errorMessage(t, rec) == "" {
				t.Fatalf("alice %s %v: expected error message", path, tc)
			}
			after := s.snapshotState(t)
			if !reflect.DeepEqual(before, after) {
				t.Fatalf("alice denied %s %v mutated state", path, tc)
			}
		}

		for _, tc := range allowedForAlice {
			body := map[string]any{tc.key: tc.id}
			if path == "/api/favorites" {
				body["starred"] = true
			} else {
				body["rating"] = 3.5
			}
			rec := s.do(t, http.MethodPost, path, body, alice)
			if rec.Code != http.StatusOK {
				t.Fatalf("alice allowed %s %v: got %d (%s)", path, tc, rec.Code, rec.Body.String())
			}
		}

		// Admin global scope: lib-b and NULL-library entities succeed; inactive
		// entities and other users' private playlists still 404.
		for _, tc := range []target{
			{"songId", "s-b"}, {"albumId", "al-b"}, {"artistId", "ar-b"},
			{"songId", "s-null"}, {"albumId", "al-null"}, {"artistId", "ar-null"},
			{"playlistId", "pl-public"},
		} {
			body := map[string]any{tc.key: tc.id}
			if path == "/api/favorites" {
				body["starred"] = true
			} else {
				body["rating"] = 2.5
			}
			rec := s.do(t, http.MethodPost, path, body, admin)
			if rec.Code != http.StatusOK {
				t.Fatalf("admin global %s %v: got %d (%s)", path, tc, rec.Code, rec.Body.String())
			}
		}
		for _, tc := range []target{{"songId", "s-inact"}, {"albumId", "al-inact"}, {"artistId", "ar-inact"}, {"playlistId", "pl-private"}} {
			body := map[string]any{tc.key: tc.id, "starred": true}
			if path == "/api/ratings" {
				body = map[string]any{tc.key: tc.id, "rating": 3.0}
			}
			rec := s.do(t, http.MethodPost, path, body, admin)
			if rec.Code != http.StatusNotFound {
				t.Fatalf("admin must not reach inactive/unviewable %s %v: got %d", path, tc, rec.Code)
			}
		}
	}

}
