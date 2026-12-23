package opensubsonic

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playback"
)

type restRecorderSpy struct{ count int }

func (s *restRecorderSpy) RecordStream(r *http.Request, userID string, ev playback.StreamEvent) {
	s.count++
}

func TestRestStreamPreloadAndFailClosedChain(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	origPath := app.seedFileSong(t, c, c.SAbbey1, "spike.mp3")
	orig, err := os.ReadFile(origPath)
	if err != nil {
		t.Fatal(err)
	}

	svc := playback.NewService(app.db, playback.Options{FFmpegPath: "/no/such/ffmpeg-rest-slice1"}, nil, nil)
	spy := &restRecorderSpy{}
	svc.SetRecorder(spy)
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

	// Preload=1 on a transcode-triggering request: original bytes, no recorder.
	rec := doRest("&id=" + c.SAbbey1 + "&maxBitRate=64&preload=1")
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), orig) {
		t.Fatalf("rest preload: status=%d bytes=%d want=%d", rec.Code, rec.Body.Len(), len(orig))
	}
	if spy.count != 0 {
		t.Fatalf("rest preload called recorder %d times", spy.count)
	}

	// Normal fail-closed request: 503 + Retry-After, zero original bytes, still
	// records stream start once (normal playback is unaffected by fail-closed).
	rec = doRest("&id=" + c.SAbbey1 + "&maxBitRate=64&transcodeFallback=0")
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("rest fail-closed status = %d, want 503", rec.Code)
	}
	if rec.Header().Get("Retry-After") != playback.RetryAfter() {
		t.Fatalf("rest fail-closed Retry-After = %q", rec.Header().Get("Retry-After"))
	}
	if bytes.Contains(rec.Body.Bytes(), orig) || rec.Body.Len() >= len(orig) {
		t.Fatal("rest fail-closed leaked original file bytes")
	}
	if spy.count != 1 {
		t.Fatalf("normal playback must record once, got %d", spy.count)
	}

	// Default legacy fallback without transcodeFallback=0 serves original bytes.
	rec = doRest("&id=" + c.SAbbey1 + "&maxBitRate=64")
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), orig) {
		t.Fatalf("rest default fallback broken: status=%d bytes=%d", rec.Code, rec.Body.Len())
	}
	if spy.count != 2 {
		t.Fatalf("default fallback normal playback records too, want 2 got %d", spy.count)
	}
}
