package opensubsonic

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/db"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playback"
	"github.com/miquelrosell99/sonarly/server/internal/modules/players"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playlists"
)

type nowPlayingReportEnv struct {
	db      *sql.DB
	router  chi.Router
	cookies map[string]*http.Cookie
}

func newNowPlayingReportEnv(t *testing.T) *nowPlayingReportEnv {
	t.Helper()
	database, err := db.OpenInMemory(context.Background())
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { database.Close() })

	mw := auth.NewMiddleware(auth.NewStore(database), database, testSecret, false)
	tracker := players.NewTracker()
	svc := playback.NewService(database, playback.Options{FFmpegPath: "ffmpeg"}, nil, nil)
	svc.SetRecorder(tracker)
	router := chi.NewRouter()
	playback.NewHandler(svc, mw).Routes(router)
	players.NewHandler(tracker, database, mw).Routes(router)
	NewHandler(database, mw, testSecret, "/music", svc, tracker, playlists.NewService(database, playlists.NewPolicy())).Routes(router)

	audioDir := t.TempDir()
	paths := make(map[string]string, 5)
	for _, name := range []string{"s1", "s2", "b1", "inactive", "nolib"} {
		p := filepath.Join(audioDir, name+".flac")
		if err := os.WriteFile(p, []byte("direct-flac-bytes-for-"+name), 0o644); err != nil {
			t.Fatal(err)
		}
		paths[name] = p
	}

	mustExec := func(q string, args ...any) {
		t.Helper()
		if _, err := database.Exec(q, args...); err != nil {
			t.Fatalf("seed %q: %v", q, err)
		}
	}
	mustExec(`INSERT INTO users (id, username, password_hash, is_admin) VALUES
		('np-alice', 'np-alice', 'x', 0),
		('np-carol', 'np-carol', 'x', 0),
		('np-admin', 'np-admin', 'x', 1)`)
	mustExec(`INSERT INTO libraries (id, name, path, created_at, updated_at) VALUES
		('np-lib-a', 'A', ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
		('np-lib-b', 'B', ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`, filepath.Join(audioDir, "a"), filepath.Join(audioDir, "b"))
	mustExec(`INSERT INTO user_libraries (user_id, library_id) VALUES
		('np-alice', 'np-lib-a'), ('np-carol', 'np-lib-b')`)
	mustExec(`INSERT INTO artists (id, name, active) VALUES ('np-ar', 'Artist', 1)`)
	mustExec(`INSERT INTO albums (id, name, artist_id, artist_name, active) VALUES ('np-al', 'Album', 'np-ar', 'Artist', 1)`)
	mustExec(`INSERT INTO songs (id, file_path, title, duration, artist_id, album_id, mtime, checksum, active, library_id, media_type) VALUES
		('np-s1', ?, 'Track One', 8, 'np-ar', 'np-al', 1, 'np-c1', 1, 'np-lib-a', 'audio/x-flac'),
		('np-s2', ?, 'Track Two', 8, 'np-ar', 'np-al', 1, 'np-c2', 1, 'np-lib-a', 'audio/x-flac'),
		('np-b1', ?, 'Track B', 8, 'np-ar', 'np-al', 1, 'np-c3', 1, 'np-lib-b', 'audio/x-flac'),
		('np-inactive', ?, 'Inactive', 8, 'np-ar', 'np-al', 1, 'np-c4', 0, 'np-lib-a', 'audio/x-flac'),
		('np-nolib', ?, 'NoLib', 8, 'np-ar', 'np-al', 1, 'np-c5', 1, NULL, 'audio/x-flac')`,
		paths["s1"], paths["s2"], paths["b1"], paths["inactive"], paths["nolib"])

	store := auth.NewStore(database)
	cookies := map[string]*http.Cookie{}
	for _, u := range []struct {
		id, name string
		admin    bool
	}{{"np-alice", "np-alice", false}, {"np-carol", "np-carol", false}, {"np-admin", "np-admin", true}} {
		sid := auth.NewSID()
		if err := store.Create(context.Background(), sid, auth.Session{UserID: u.id, Username: u.name, IsAdmin: u.admin}); err != nil {
			t.Fatal(err)
		}
		rec := httptest.NewRecorder()
		auth.WriteSessionCookie(rec, testSecret, false, sid)
		cookies[u.id] = rec.Result().Cookies()[0]
	}

	return &nowPlayingReportEnv{db: database, router: router, cookies: cookies}
}

func (e *nowPlayingReportEnv) do(method, target string, cookie *http.Cookie, body string) *httptest.ResponseRecorder {
	var reader *bytes.Reader
	if body != "" {
		reader = bytes.NewReader([]byte(body))
	} else {
		reader = bytes.NewReader(nil)
	}
	req := httptest.NewRequest(method, target, reader)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if cookie != nil {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, req)
	return rec
}

func (e *nowPlayingReportEnv) activePlayers(t *testing.T, cookie *http.Cookie) []map[string]any {
	t.Helper()
	rec := e.do(http.MethodGet, "/api/players", cookie, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/players status %d body %s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Players []map[string]any `json:"players"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	return payload.Players
}

func (e *nowPlayingReportEnv) restNowPlaying(t *testing.T, cookie *http.Cookie) []any {
	t.Helper()
	rec := e.do(http.MethodGet, "/rest/getNowPlaying.view?f=json", cookie, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("getNowPlaying status %d body %s", rec.Code, rec.Body.String())
	}
	var payload map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	env := payload["subsonic-response"].(map[string]any)
	return env["nowPlaying"].(map[string]any)["entry"].([]any)
}

func TestNowPlayingReportGaplessHandoffContract(t *testing.T) {
	env := newNowPlayingReportEnv(t)
	alice := env.cookies["np-alice"]
	carol := env.cookies["np-carol"]

	// Speculative preload via /rest (the web player's streamUrl surface) writes
	// neither tracker entries nor play_count/listening_history.
	pre := env.do(http.MethodGet, "/rest/stream.view?id=np-s2&preload=1&c=tab-1", alice, "")
	if pre.Code != http.StatusOK || pre.Body.Len() == 0 {
		t.Fatalf("preload stream status=%d bytes=%d", pre.Code, pre.Body.Len())
	}
	if got := len(env.activePlayers(t, alice)); got != 0 {
		t.Fatalf("preload polluted now-playing: %d players", got)
	}

	// Handoff beacon reports the buffered track under the exact tab c key.
	rep := env.do(http.MethodPost, "/api/me/now-playing?c=tab-1", alice, `{"songId":"np-s2"}`)
	if rep.Code != http.StatusOK || rep.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("report status=%d content-type=%q body=%s", rep.Code, rep.Header().Get("Content-Type"), rep.Body.String())
	}
	var okBody map[string]any
	if err := json.Unmarshal(rep.Body.Bytes(), &okBody); err != nil || okBody["ok"] != true {
		t.Fatalf("report body = %s (%v)", rep.Body.String(), err)
	}

	native := env.activePlayers(t, alice)
	if len(native) != 1 || native[0]["songId"] != "np-s2" || native[0]["clientId"] != "tab-1" || native[0]["songTitle"] != "Track Two" {
		t.Fatalf("native /api/players after handoff = %+v", native)
	}
	rest := env.restNowPlaying(t, alice)
	if len(rest) != 1 {
		t.Fatalf("/rest getNowPlaying entries = %d, want 1", len(rest))
	}
	restEntry := rest[0].(map[string]any)
	if restEntry["playerName"] != "tab-1" || restEntry["entry"].(map[string]any)["id"] != "np-s2" {
		t.Fatalf("/rest getNowPlaying entry = %+v", restEntry)
	}

	// Two tabs (c values) for the same user stay distinct; another user's
	// identical c value keys under user B and cannot overwrite user A.
	env.do(http.MethodPost, "/api/me/now-playing?c=tab-1", alice, `{"songId":"np-s1"}`)
	env.do(http.MethodPost, "/api/me/now-playing?c=tab-2", alice, `{"songId":"np-s2"}`)
	env.do(http.MethodPost, "/api/me/now-playing?c=tab-1", carol, `{"songId":"np-b1"}`)
	playersList := env.activePlayers(t, alice)
	if len(playersList) != 3 {
		t.Fatalf("want 3 isolated player entries, got %+v", playersList)
	}
	byKey := map[string]string{}
	for _, p := range playersList {
		byKey[p["userId"].(string)+"|"+p["clientId"].(string)] = p["songId"].(string)
	}
	if byKey["np-alice|tab-1"] != "np-s1" || byKey["np-alice|tab-2"] != "np-s2" || byKey["np-carol|tab-1"] != "np-b1" {
		t.Fatalf("tracker keys mixed: %v", byKey)
	}

	// Neither preload nor beacon touches scrobble-owned tables.
	var plays, hist int
	if err := env.db.QueryRow(`SELECT COALESCE(SUM(play_count),0) FROM user_songs`).Scan(&plays); err != nil {
		t.Fatal(err)
	}
	if err := env.db.QueryRow(`SELECT COUNT(*) FROM listening_history`).Scan(&hist); err != nil {
		t.Fatal(err)
	}
	if plays != 0 || hist != 0 {
		t.Fatalf("now-playing report wrote play_count/history: plays=%d hist=%d", plays, hist)
	}
	// Scrobbling afterwards still works exactly once.
	sc := env.do(http.MethodPost, "/api/songs/np-s2/scrobble", alice, `{"client":"web","source":"web"}`)
	if sc.Code != http.StatusOK {
		t.Fatalf("scrobble status %d", sc.Code)
	}
	if err := env.db.QueryRow(`SELECT play_count FROM user_songs WHERE user_id='np-alice' AND song_id='np-s2'`).Scan(&plays); err != nil {
		t.Fatal(err)
	}
	if plays != 1 {
		t.Fatalf("scrobble play_count = %d, want 1", plays)
	}
}

func TestNowPlayingReportValidationScopeAndAuth(t *testing.T) {
	env := newNowPlayingReportEnv(t)
	alice := env.cookies["np-alice"]
	carol := env.cookies["np-carol"]
	admin := env.cookies["np-admin"]

	// Establish a known baseline tracker entry that denied calls must leave alone.
	if rec := env.do(http.MethodPost, "/api/me/now-playing?c=base", alice, `{"songId":"np-s1"}`); rec.Code != http.StatusOK {
		t.Fatalf("baseline report failed: %d %s", rec.Code, rec.Body.String())
	}

	cases := []struct {
		name   string
		cookie *http.Cookie
		target string
		body   string
		want   int
	}{
		{"unauthenticated", nil, "/api/me/now-playing?c=x", `{"songId":"np-s1"}`, http.StatusUnauthorized},
		{"missing songId", alice, "/api/me/now-playing?c=x", `{}`, http.StatusBadRequest},
		{"empty songId", alice, "/api/me/now-playing?c=x", `{"songId":""}`, http.StatusBadRequest},
		{"invalid JSON", alice, "/api/me/now-playing?c=x", `{"songId":`, http.StatusBadRequest},
		{"out of scope other library", alice, "/api/me/now-playing?c=x", `{"songId":"np-b1"}`, http.StatusNotFound},
		{"inactive song", alice, "/api/me/now-playing?c=x", `{"songId":"np-inactive"}`, http.StatusNotFound},
		{"NULL library non-admin", alice, "/api/me/now-playing?c=x", `{"songId":"np-nolib"}`, http.StatusNotFound},
		{"nonexistent song", alice, "/api/me/now-playing?c=x", `{"songId":"does-not-exist"}`, http.StatusNotFound},
		{"carol cannot report alice song", carol, "/api/me/now-playing?c=x", `{"songId":"np-s2"}`, http.StatusNotFound},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := env.do(http.MethodPost, tc.target, tc.cookie, tc.body)
			if rec.Code != tc.want {
				t.Fatalf("status = %d, want %d (body %s)", rec.Code, tc.want, rec.Body.String())
			}
			var errBody map[string]any
			if err := json.Unmarshal(rec.Body.Bytes(), &errBody); err != nil || errBody["error"] == nil {
				t.Fatalf("expected JSON error contract, got %q (%v)", rec.Body.String(), err)
			}
			// Only the baseline entry for np-alice|base exists (alice's entry
			// stays np-s1); failures never write a tracker row.
			list := env.activePlayers(t, alice)
			if len(list) != 1 || list[0]["clientId"] != "base" || list[0]["songId"] != "np-s1" {
				t.Fatalf("tracker changed on rejected request: %+v", list)
			}
		})
	}

	// Admin scope includes active NULL-library rows (matches Stream rules).
	if rec := env.do(http.MethodPost, "/api/me/now-playing?c=admin-tab", admin, `{"songId":"np-nolib"}`); rec.Code != http.StatusOK {
		t.Fatalf("admin NULL-library report status = %d body %s", rec.Code, rec.Body.String())
	}
}
