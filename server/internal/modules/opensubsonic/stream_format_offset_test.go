package opensubsonic

import (
	"bytes"
	"os"
	"os/exec"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playback"
	"net/http"
	"net/http/httptest"
)

// TestRestStreamFormatTimeOffsetAndReplayGain pins the /rest stream param
// wiring into playback.Service (R5 Slice 5.3 delta).
func TestRestStreamFormatTimeOffsetAndReplayGain(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not on PATH")
	}
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	origPath := app.seedFileSong(t, c, c.SAbbey1, "spike.mp3")
	orig, err := os.ReadFile(origPath)
	if err != nil {
		t.Fatal(err)
	}
	app.exec(t, `UPDATE songs SET replay_gain = -6, replay_gain_album = -3 WHERE id = ?`, c.SAbbey1)

	svc := playback.NewService(app.db, playback.Options{}, nil, nil)
	mw := auth.NewMiddleware(app.store, app.db, testSecret, false)
	h := NewHandler(app.db, mw, testSecret, "/music", svc, app.tracker, app.playlists)
	r := chi.NewRouter()
	h.Routes(r)

	doRest := func(extra string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, authedURL("/rest/stream.view", extra), nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	raw := doRest("&id=" + c.SAbbey1 + "&format=raw&maxBitRate=64&timeOffset=1")
	if raw.Code != http.StatusOK || !bytes.Equal(raw.Body.Bytes(), orig) {
		t.Fatalf("format=raw must return exact original bytes: status=%d len=%d want=%d", raw.Code, raw.Body.Len(), len(orig))
	}

	opus := doRest("&id=" + c.SAbbey1 + "&format=opus&timeOffset=1&maxBitRate=128")
	if opus.Code != http.StatusOK || opus.Header().Get("Content-Type") != "audio/opus" || !bytes.HasPrefix(opus.Body.Bytes(), []byte("OggS")) {
		t.Fatalf("format=opus&timeOffset=1: status=%d CT=%q bytes=%d", opus.Code, opus.Header().Get("Content-Type"), opus.Body.Len())
	}

	rg := doRest("&id=" + c.SAbbey1 + "&replayGain=track")
	wantFactor := playback.ReplayGainLinear(func() *float64 { v := -6.0; return &v }(), func() *float64 { v := -3.0; return &v }(), "track", 0)
	if rg.Code != http.StatusOK || rg.Header().Get("X-ReplayGain-Applied") == "" || wantFactor == 1 {
		t.Fatalf("replayGain=track transcode header missing: status=%d header=%q", rg.Code, rg.Header().Get("X-ReplayGain-Applied"))
	}

	// Legacy stream without new params stays unchanged (no gain header).
	legacy := doRest("&id=" + c.SAbbey1 + "&maxBitRate=64")
	if legacy.Code != http.StatusOK || legacy.Header().Get("X-ReplayGain-Applied") != "" {
		t.Fatalf("legacy stream must not carry X-ReplayGain-Applied: %v", legacy.Header())
	}
}
