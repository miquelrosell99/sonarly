package catalog_test

import (
	"net/http"
	"testing"
)

// TestSongReplayGainAlbumSerialization pins replayGainAlbum in native Song JSON
// (including list rows) and omits it cleanly when NULL.
func TestSongReplayGainAlbumSerialization(t *testing.T) {
	s := newSeededServer(t)
	ck := s.session(t, "user-alice", "alice", false)
	s.mustExec(t, `UPDATE songs SET replay_gain_album = -4.25 WHERE id = 's-a1'`)

	rec := s.do(t, http.MethodGet, "/api/songs/s-a1", ck)
	if rec.Code != http.StatusOK {
		t.Fatalf("get song: %d %s", rec.Code, rec.Body.String())
	}
	song, ok := decodeMap(t, rec)["song"].(map[string]any)
	if !ok {
		t.Fatalf("missing song object: %s", rec.Body.String())
	}
	if song["replayGain"] != -3.5 || song["replayGainAlbum"] != -4.25 {
		t.Fatalf("gains = track:%v album:%v, want -3.5 and -4.25", song["replayGain"], song["replayGainAlbum"])
	}

	rec2 := s.do(t, http.MethodGet, "/api/songs/s-a2", ck)
	song2 := decodeMap(t, rec2)["song"].(map[string]any)
	if _, present := song2["replayGainAlbum"]; present {
		t.Fatalf("NULL replayGainAlbum must be omitted by omitempty: %v", song2)
	}
}
