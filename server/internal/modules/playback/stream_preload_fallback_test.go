package playback

import (
	"bytes"
	"net/http"
	"strings"
	"sync"
	"testing"
)

type recordingSpy struct {
	mu    sync.Mutex
	songs []string
	cIDs  []string
}

func (s *recordingSpy) RecordStream(r *http.Request, userID string, ev StreamEvent) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.songs = append(s.songs, ev.SongID)
	s.cIDs = append(s.cIDs, r.URL.Query().Get("c"))
}

func (s *recordingSpy) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.songs)
}

func (s *recordingSpy) snapshot() ([]string, []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.songs...), append([]string(nil), s.cIDs...)
}

func fakeSpawnCount(t *testing.T) int {
	t.Helper()
	lines := readFakeArgv(t)
	if len(lines) == 1 && strings.TrimSpace(lines[0]) == "" {
		return 0
	}
	return len(lines)
}

func rawGet(t *testing.T, env *testEnv, path string, cookie *http.Cookie, rangeHeader string) *http.Response {
	t.Helper()
	req, err := http.NewRequest(http.MethodGet, env.srv.URL+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	if rangeHeader != "" {
		req.Header.Set("Range", rangeHeader)
	}
	if cookie != nil {
		req.AddCookie(cookie)
	}
	res, err := env.client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func TestPreloadSkipsRecorderAndNeverSpawnsFFmpeg(t *testing.T) {
	fake := fakeFFmpeg(t, `printf '\377\373\220\144\144\144\144'`)
	env := newEnv(t, Options{FFmpegPath: fake})
	spy := &recordingSpy{}
	env.svc.SetRecorder(spy)
	// alice prefers mp3 and s-a2 is flac → normal request transcodes.
	alice := env.cookie(t, "user-alice", "alice", false)
	orig := fileBytes(t, env.files["s-a2"])

	// Normal playback: records exactly once and transcodes once.
	res, body := env.do(t, "GET", "/api/stream/s-a2?c=tab-one", alice, nil)
	if res.StatusCode != 200 || !bytes.Contains(body, []byte{0xff, 0xfb, 0x90, 0x64}) {
		t.Fatalf("normal transcode failed: status=%d body=%dB", res.StatusCode, len(body))
	}
	if got := fakeSpawnCount(t); got != 1 {
		t.Fatalf("normal playback spawned %d ffmpeg processes, want 1", got)
	}
	if spy.count() != 1 {
		t.Fatalf("normal playback recorded %d times, want exactly once", spy.count())
	}
	songs, cids := spy.snapshot()
	if songs[0] != "s-a2" || cids[0] != "tab-one" {
		t.Fatalf("recorded event = %v c=%v", songs, cids)
	}
	env.drainSpawned()

	// Preload on a transcode-decided stream (preload=1 and preload=true):
	// direct original bytes, no new ffmpeg spawn, no recorder call.
	for _, preloadVal := range []string{"1", "true"} {
		rec := rawGet(t, env, "/api/stream/s-a2?maxBitRate=64&preload="+preloadVal+"&c=tab-one", alice, "bytes=0-9")
		pbody := readAll(t, rec)
		if rec.StatusCode != http.StatusPartialContent {
			t.Fatalf("preload=1 Range status = %d, body %dB", rec.StatusCode, len(pbody))
		}
		if !bytes.Equal(pbody, orig[:10]) {
			t.Fatalf("preload=1 must serve direct original bytes, got %d bytes", len(pbody))
		}
		if rec.Header.Get("Content-Type") != "audio/x-flac" {
			t.Fatalf("preload direct Content-Type = %q, want audio/x-flac", rec.Header.Get("Content-Type"))
		}
	}
	// Full preload body also matches original file.
	rec := rawGet(t, env, "/api/stream/s-a2?preload=1", alice, "")
	full := readAll(t, rec)
	if rec.StatusCode != 200 || !bytes.Equal(full, orig) {
		t.Fatalf("full preload body mismatch: status=%d bytes=%d want=%d", rec.StatusCode, len(full), len(orig))
	}
	if got := fakeSpawnCount(t); got != 1 {
		t.Fatalf("preload spawned ffmpeg: total spawns = %d, want still 1", got)
	}
	select {
	case pid := <-env.svc.TranscodingStreamer().spawned:
		t.Fatalf("preload spawned ffmpeg PID %d", pid)
	default:
	}
	if spy.count() != 1 {
		t.Fatalf("preload changed recorder count to %d, want 1", spy.count())
	}

	// Neither preload nor plain stream-start recording writes play_count or history.
	var plays, hist int
	if err := env.db.QueryRow(`SELECT COALESCE(SUM(play_count),0) FROM user_songs WHERE user_id = 'user-alice'`).Scan(&plays); err != nil {
		t.Fatal(err)
	}
	if err := env.db.QueryRow(`SELECT COUNT(*) FROM listening_history WHERE user_id = 'user-alice'`).Scan(&hist); err != nil {
		t.Fatal(err)
	}
	if plays != 0 || hist != 0 {
		t.Fatalf("stream requests must not write play_count/history (scrobble does): plays=%d hist=%d", plays, hist)
	}

	// Normal non-preload request after preload still records normally.
	env.do(t, "GET", "/api/stream/s-a2?preload=yes&c=tab-one", alice, nil)
	if spy.count() != 2 {
		t.Fatalf("preload=yes must be normal playback (recorder count %d, want 2)", spy.count())
	}
}

func TestTranscodeFailClosedPolicy(t *testing.T) {
	t.Run("default fallback still serves original bytes", func(t *testing.T) {
		env := newEnv(t, Options{FFmpegPath: "/no/such/ffmpeg-slice1"})
		alice := env.cookie(t, "user-alice", "alice", false)
		for _, suffix := range []string{"", "&transcodeFallback=1"} {
			res, body := env.do(t, "GET", "/api/stream/s-a2?maxBitRate=64"+suffix, alice, nil)
			if res.StatusCode != 200 || !bytes.Equal(body, fileBytes(t, env.files["s-a2"])) {
				t.Fatalf("default R5 fallback broken (suffix %q): status=%d bytes=%d", suffix, res.StatusCode, len(body))
			}
		}
	})

	t.Run("transcodeFallback=0 returns 503 Retry-After and zero original bytes", func(t *testing.T) {
		env := newEnv(t, Options{FFmpegPath: "/no/such/ffmpeg-slice1"})
		alice := env.cookie(t, "user-alice", "alice", false)
		orig := fileBytes(t, env.files["s-a2"])
		res, body := env.do(t, "GET", "/api/stream/s-a2?maxBitRate=64&transcodeFallback=0", alice, nil)
		if res.StatusCode != http.StatusServiceUnavailable {
			t.Fatalf("fail-closed status = %d, want 503 (body %q)", res.StatusCode, string(body))
		}
		if got := res.Header.Get("Retry-After"); got != RetryAfter() || got == "" {
			t.Fatalf("Retry-After = %q, want %q", got, RetryAfter())
		}
		if bytes.Contains(body, orig) || len(body) >= len(orig) {
			t.Fatalf("fail-closed leaked original bytes (len=%d, orig=%d)", len(body), len(orig))
		}
		if strings.Contains(string(body), string(orig[:64])) {
			t.Fatal("fail-closed body contains original file header bytes")
		}
	})

	t.Run("ErrSlotsFull keeps 503 under fail-closed and default", func(t *testing.T) {
		env := newEnv(t, Options{FFmpegPath: fakeFFmpeg(t, `printf '\377\373\220\144'`), MaxConcurrentTranscodes: 1})
		alice := env.cookie(t, "user-alice", "alice", false)
		ts := env.svc.transcode
		ts.sem <- struct{}{} // hold the single slot without spawning a process
		defer func() { <-ts.sem }()

		for _, suffix := range []string{"", "&transcodeFallback=0"} {
			res, body := env.do(t, "GET", "/api/stream/s-a2?maxBitRate=64"+suffix, alice, nil)
			if res.StatusCode != http.StatusServiceUnavailable {
				t.Fatalf("slots-full status = %d, want 503", res.StatusCode)
			}
			if res.Header.Get("Retry-After") != RetryAfter() {
				t.Fatalf("slots-full Retry-After = %q", res.Header.Get("Retry-After"))
			}
			if !strings.Contains(string(body), "Transcode slots full") {
				t.Fatalf("expected slots-full body, got %q", string(body))
			}
		}
	})
}
