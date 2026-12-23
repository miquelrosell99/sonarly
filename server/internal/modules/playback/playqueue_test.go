package playback

import (
	"encoding/json"
	"net/http"
	"testing"
)

type pqWire struct {
	SongIDs       []string `json:"songIds"`
	CurrentSongID *string  `json:"currentSongId"`
	PositionMs    int      `json:"positionMs"`
	UpdatedAt     *string  `json:"updatedAt"`
}

type pqResp struct {
	Queue pqWire   `json:"queue"`
	Songs []struct {
		ID    string `json:"id"`
		Title string `json:"title"`
	} `json:"songs"`
}

func doPlayQueueGet(t *testing.T, e *testEnv, cookie *http.Cookie, path string) (int, pqResp) {
	t.Helper()
	if path == "" {
		path = "/api/me/play-queue"
	}
	res, body := e.do(t, http.MethodGet, path, cookie, nil)
	var out pqResp
	if res.StatusCode == http.StatusOK {
		if err := json.Unmarshal(body, &out); err != nil {
			t.Fatalf("decode GET play-queue %s: %v", body, err)
		}
	}
	return res.StatusCode, out
}

func doPlayQueuePut(t *testing.T, e *testEnv, cookie *http.Cookie, payload map[string]any) (int, pqResp, map[string]any) {
	t.Helper()
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	res, body := e.do(t, http.MethodPut, "/api/me/play-queue", cookie, string(raw))
	var out pqResp
	if err := json.Unmarshal(body, &out); err != nil && res.StatusCode != http.StatusBadRequest {
		t.Fatalf("decode PUT play-queue (%d %s): %v", res.StatusCode, body, err)
	}
	var generic map[string]any
	json.Unmarshal(body, &generic)
	return res.StatusCode, out, generic
}

func TestNativePlayQueueRoundTripOrderDuplicatesAndMsUnit(t *testing.T) {
	e := newEnv(t, Options{})
	alice := e.cookie(t, "user-alice", "alice", false)

	// Empty initial state: 200 with updatedAt null, empty songIds and songs.
	code, initial := doPlayQueueGet(t, e, alice, "")
	if code != http.StatusOK || initial.Queue.UpdatedAt != nil || initial.Queue.SongIDs == nil || len(initial.Queue.SongIDs) != 0 || initial.Queue.CurrentSongID != nil || initial.Queue.PositionMs != 0 {
		t.Fatalf("initial empty queue = %+v (code %d)", initial, code)
	}

	cur := "s-a2"
	code, saved, _ := doPlayQueuePut(t, e, alice, map[string]any{
		"songIds":       []string{"s-a1", "s-a2", "s-a1", "s-odd"},
		"currentSongId": cur,
		"positionMs":    12345,
	})
	if code != http.StatusOK {
		t.Fatalf("PUT code = %d", code)
	}
	if saved.Queue.UpdatedAt == nil {
		t.Fatal("updatedAt must be non-null after save")
	}
	if saved.Queue.PositionMs != 12345 {
		t.Fatalf("positionMs = %d, want exact 12345 ms", saved.Queue.PositionMs)
	}
	wantIDs := []string{"s-a1", "s-a2", "s-a1", "s-odd"}
	if len(saved.Queue.SongIDs) != len(wantIDs) {
		t.Fatalf("songIds = %v", saved.Queue.SongIDs)
	}
	for i, want := range wantIDs {
		if saved.Queue.SongIDs[i] != want || saved.Songs[i].ID != want {
			t.Fatalf("index %d: songIds[%d]=%s songs[%d].id=%s, want %s (order+duplicates+alignment)",
				i, i, saved.Queue.SongIDs[i], i, saved.Songs[i].ID, want)
		}
	}

	code, got := doPlayQueueGet(t, e, alice, "")
	if code != http.StatusOK || got.Queue.PositionMs != 12345 || *got.Queue.CurrentSongID != "s-a2" || *got.Queue.UpdatedAt != *saved.Queue.UpdatedAt {
		t.Fatalf("GET round-trip = %+v (code %d)", got, code)
	}

	// Queue saves and bookmark saves never touch play counts or listening history.
	e.mustExec(t, `INSERT INTO bookmarks (user_id, song_id, position) VALUES ('user-alice', 's-a2', 12345)`)
	var historyRows, playCountRows int
	e.db.QueryRow(`SELECT COUNT(1) FROM listening_history WHERE user_id = 'user-alice'`).Scan(&historyRows)
	e.db.QueryRow(`SELECT COUNT(1) FROM user_songs WHERE user_id = 'user-alice' AND COALESCE(play_count, 0) > 0`).Scan(&playCountRows)
	if historyRows != 0 || playCountRows != 0 {
		t.Fatalf("play queue/bookmark writes polluted listening history (%d) or play counts (%d)", historyRows, playCountRows)
	}
}

func TestNativePlayQueueScopeFilteringAndReadAdjustment(t *testing.T) {
	e := newEnv(t, Options{})
	alice := e.cookie(t, "user-alice", "alice", false)
	admin := e.cookie(t, "user-admin", "root", true)

	// Write filter: s-b1 (lib-b), s-nolib (NULL library), s-inactive, missing all dropped.
	curOut := "s-b1"
	code, saved, _ := doPlayQueuePut(t, e, alice, map[string]any{
		"songIds":       []string{"s-a1", "s-b1", "s-nolib", "s-inactive", "missing", "s-a2"},
		"currentSongId": curOut,
		"positionMs":    5000,
	})
	if code != http.StatusOK || len(saved.Queue.SongIDs) != 2 || saved.Queue.SongIDs[0] != "s-a1" || saved.Queue.SongIDs[1] != "s-a2" {
		t.Fatalf("scoped PUT songIds = %v (code %d)", saved.Queue.SongIDs, code)
	}
	// Requested current was filtered out: fall back to first remaining song and reset position to 0.
	if saved.Queue.CurrentSongID == nil || *saved.Queue.CurrentSongID != "s-a1" || saved.Queue.PositionMs != 0 {
		t.Fatalf("filtered-out current rule: cur=%v pos=%d, want s-a1 / 0", saved.Queue.CurrentSongID, saved.Queue.PositionMs)
	}

	// Read filter: simulate a stored row holding ids that later left scope/liveness
	// (out-of-scope s-b1, admin-only NULL-library s-nolib, inactive s-inactive, deleted missing).
	e.mustExec(t, `UPDATE user_play_queues SET song_ids = '["s-a2","s-b1","s-nolib","s-inactive","missing","s-a1"]',
		current_song_id = 's-b1', position_ms = 7777 WHERE user_id = 'user-alice'`)
	_, got := doPlayQueueGet(t, e, alice, "")
	if len(got.Queue.SongIDs) != 2 || got.Queue.SongIDs[0] != "s-a2" || got.Queue.SongIDs[1] != "s-a1" {
		t.Fatalf("read-filtered songIds = %v, want [s-a2 s-a1]", got.Queue.SongIDs)
	}
	// Stored current s-b1 dropped out -> current becomes first remaining s-a2, position reset 0.
	if got.Queue.CurrentSongID == nil || *got.Queue.CurrentSongID != "s-a2" || got.Queue.PositionMs != 0 {
		t.Fatalf("read fallback: cur=%v pos=%d, want s-a2 / 0", got.Queue.CurrentSongID, got.Queue.PositionMs)
	}

	// Current preserved -> position preserved even when siblings dropped.
	e.mustExec(t, `UPDATE user_play_queues SET current_song_id = 's-a1', position_ms = 4242 WHERE user_id = 'user-alice'`)
	_, kept := doPlayQueueGet(t, e, alice, "")
	if kept.Queue.CurrentSongID == nil || *kept.Queue.CurrentSongID != "s-a1" || kept.Queue.PositionMs != 4242 {
		t.Fatalf("preserved current rule: cur=%v pos=%d, want s-a1 / 4242", kept.Queue.CurrentSongID, kept.Queue.PositionMs)
	}

	// Admin writes queue containing s-nolib + s-b1: admin reads both, user B (alice)
	// still only sees her own row (never admin's queue).
	code, _, _ = doPlayQueuePut(t, e, admin, map[string]any{
		"songIds":       []string{"s-nolib", "s-b1"},
		"currentSongId": "s-nolib",
		"positionMs":    321,
	})
	if code != http.StatusOK {
		t.Fatalf("admin PUT code %d", code)
	}
	_, adminGet := doPlayQueueGet(t, e, admin, "")
	if len(adminGet.Queue.SongIDs) != 2 || adminGet.Queue.SongIDs[0] != "s-nolib" {
		t.Fatalf("admin queue = %v, want [s-nolib s-b1]", adminGet.Queue.SongIDs)
	}
	_, aliceGet := doPlayQueueGet(t, e, alice, "")
	if len(aliceGet.Queue.SongIDs) != 2 || aliceGet.Queue.SongIDs[0] != "s-a2" {
		t.Fatalf("user isolation violated: alice sees %v", aliceGet.Queue.SongIDs)
	}

	// Library unassigned after write: non-admin read drops songs from that library.
	e.mustExec(t, `DELETE FROM user_libraries WHERE user_id = 'user-alice' AND library_id = 'lib-a'`)
	_, emptyAfterRevoke := doPlayQueueGet(t, e, alice, "")
	if len(emptyAfterRevoke.Queue.SongIDs) != 0 || emptyAfterRevoke.Queue.CurrentSongID != nil || emptyAfterRevoke.Queue.PositionMs != 0 {
		t.Fatalf("revoked library still visible: %+v", emptyAfterRevoke.Queue)
	}
}

func TestNativePlayQueueAuthUserIdIgnoredAndValidation(t *testing.T) {
	e := newEnv(t, Options{})
	alice := e.cookie(t, "user-alice", "alice", false)
	carol := e.cookie(t, "user-carol", "carol", false)

	if code, _ := doPlayQueueGet(t, e, nil, ""); code != http.StatusUnauthorized {
		t.Fatalf("anonymous GET code = %d, want 401", code)
	}
	if code, _, _ := doPlayQueuePut(t, e, nil, map[string]any{"songIds": []string{"s-a1"}}); code != http.StatusUnauthorized {
		t.Fatalf("anonymous PUT code = %d, want 401", code)
	}

	// userId in body is ignored — owner is always the session identity.
	code, _, _ := doPlayQueuePut(t, e, alice, map[string]any{
		"userId":  "user-carol",
		"songIds": []string{"s-a1"},
	})
	if code != http.StatusOK {
		t.Fatalf("alice PUT code %d", code)
	}
	_, carolGet := doPlayQueueGet(t, e, carol, "")
	if len(carolGet.Queue.SongIDs) != 0 || carolGet.Queue.UpdatedAt != nil {
		t.Fatalf("userId in body wrote another user's row: %+v", carolGet.Queue)
	}
	_, aliceGet := doPlayQueueGet(t, e, alice, "")
	if len(aliceGet.Queue.SongIDs) != 1 {
		t.Fatal("alice row missing")
	}

	if code, _, _ := doPlayQueuePut(t, e, alice, map[string]any{"positionMs": 1}); code != http.StatusBadRequest {
		t.Fatalf("missing songIds code = %d, want 400", code)
	}
	if code, _, _ := doPlayQueuePut(t, e, alice, map[string]any{"songIds": []string{}, "positionMs": -1}); code != http.StatusBadRequest {
		t.Fatalf("negative positionMs code = %d, want 400", code)
	}
	if code, _, _ := doPlayQueuePut(t, e, alice, map[string]any{"songIds": []string{}, "baseUpdatedAt": "not-a-time"}); code != http.StatusBadRequest {
		t.Fatalf("invalid baseUpdatedAt code = %d, want 400", code)
	}
}

func TestNativePlayQueueBaseUpdatedAtConflictAndMonotonicClock(t *testing.T) {
	e := newEnv(t, Options{})
	alice := e.cookie(t, "user-alice", "alice", false)

	// First write with baseUpdatedAt omitted (LWW) succeeds.
	code, first, _ := doPlayQueuePut(t, e, alice, map[string]any{"songIds": []string{"s-a1"}, "positionMs": 1000})
	if code != http.StatusOK || first.Queue.UpdatedAt == nil {
		t.Fatalf("first PUT failed: %d", code)
	}
	u1 := *first.Queue.UpdatedAt

	// Rapid successive writes with matching base chain strictly increase updatedAt (ms bump on tie).
	code, second, _ := doPlayQueuePut(t, e, alice, map[string]any{
		"songIds": []string{"s-a2"}, "positionMs": 2000, "baseUpdatedAt": u1,
	})
	if code != http.StatusOK {
		t.Fatalf("fresh base PUT code = %d, want 200", code)
	}
	u2 := *second.Queue.UpdatedAt
	if u2 <= u1 {
		t.Fatalf("monotonic updatedAt violated: u2=%q <= u1=%q", u2, u1)
	}

	// Stale base -> 409 with server queue payload and row untouched.
	code, conflict, raw := doPlayQueuePut(t, e, alice, map[string]any{
		"songIds": []string{"s-odd"}, "positionMs": 9999, "baseUpdatedAt": u1,
	})
	if code != http.StatusConflict {
		t.Fatalf("stale base code = %d, want 409 (%v)", code, raw)
	}
	if conflict.Queue.UpdatedAt == nil || *conflict.Queue.UpdatedAt != u2 ||
		len(conflict.Queue.SongIDs) != 1 || conflict.Queue.SongIDs[0] != "s-a2" ||
		conflict.Songs[0].ID != "s-a2" || raw["error"] == nil {
		t.Fatalf("409 body must carry current server queue: %+v", conflict)
	}
	_, after := doPlayQueueGet(t, e, alice, "")
	if after.Queue.SongIDs[0] != "s-a2" || *after.Queue.UpdatedAt != u2 || after.Queue.PositionMs != 2000 {
		t.Fatalf("stale conflict overwrote stored row: %+v", after.Queue)
	}

	// A fresh device (no base) still overwrites via LWW.
	code, lww, _ := doPlayQueuePut(t, e, alice, map[string]any{"songIds": []string{}, "positionMs": 500})
	if code != http.StatusOK || len(lww.Queue.SongIDs) != 0 || lww.Queue.CurrentSongID != nil || lww.Queue.PositionMs != 0 {
		t.Fatalf("LWW overwrite failed: %+v", lww.Queue)
	}
}
