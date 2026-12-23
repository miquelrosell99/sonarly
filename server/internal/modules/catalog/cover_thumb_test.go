package catalog_test

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/covercache"
	"github.com/miquelrosell99/sonarly/server/internal/db"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/catalog"
)

func nativeCoverPNG(t *testing.T, w, h int, c color.Color) []byte {
	t.Helper()
	m := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			m.Set(x, y, c)
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, m); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestNativeCoverSizeETagAndScopeBeforeCache(t *testing.T) {
	database, err := db.OpenInMemory(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { database.Close() })
	store := auth.NewStore(database)
	mw := auth.NewMiddleware(store, database, testSecret, false)
	r := chi.NewRouter()
	cacheDir := t.TempDir()
	catalog.NewHandler(catalog.NewService(database, nil), mw, catalog.WithCoverCache(covercache.New(covercache.Config{Dir: cacheDir}))).Routes(r)
	s := &server{db: database, store: store, router: r}
	s.seed(t)

	alice := s.session(t, "user-alice", "alice", false)
	carol := s.session(t, "user-carol", "carol", false)

	pngData := nativeCoverPNG(t, 1200, 800, color.RGBA{20, 160, 90, 255})
	s.mustExec(t, `INSERT INTO cover_arts (id, format, data, hash) VALUES ('ca-real', 'image/png', ?, 'h-real')`, pngData)
	s.mustExec(t, `UPDATE albums SET cover_art_id = 'ca-real' WHERE id = 'al-a1'`)

	// Size omitted → exact original bytes + format + Cache-Control + strong ETag.
	rec := s.do(t, http.MethodGet, "/api/cover-art/ca-real", alice)
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), pngData) || rec.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("native default response changed: code=%d ct=%q", rec.Code, rec.Header().Get("Content-Type"))
	}
	etagDefault := rec.Header().Get("ETag")
	if etagDefault != covercache.ETag(pngData) || rec.Header().Get("Cache-Control") != "private, max-age=86400" {
		t.Fatalf("native default headers etag=%q cc=%q", etagDefault, rec.Header().Get("Cache-Control"))
	}

	for _, inm := range []string{etagDefault, "W/" + etagDefault, `"other", ` + etagDefault, "*"} {
		req := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real", nil)
		req.AddCookie(alice)
		req.Header.Set("If-None-Match", inm)
		w := httptest.NewRecorder()
		s.router.ServeHTTP(w, req)
		if w.Code != http.StatusNotModified || w.Body.Len() != 0 || w.Header().Get("ETag") != etagDefault || w.Header().Get("Cache-Control") != "private, max-age=86400" {
			t.Fatalf("native 304 failed for %q: code=%d headers=%v", inm, w.Code, w.Header())
		}
	}

	// size=200 → JPEG q85 200x133 + ETag, cached on disk.
	req := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real?size=200", nil)
	req.AddCookie(alice)
	w := httptest.NewRecorder()
	s.router.ServeHTTP(w, req)
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("native size=200 code=%d ct=%q", w.Code, w.Header().Get("Content-Type"))
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(w.Body.Bytes()))
	if err != nil || cfg.Width != 200 || cfg.Height != 133 {
		t.Fatalf("native size=200 dims=%+v err=%v", cfg, err)
	}
	etagSized := w.Header().Get("ETag")

	// size-omitted + size=200 native requests both write only 0 / 1 resized files.
	req2 := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real?size=200", nil)
	req2.AddCookie(alice)
	req2.Header.Set("If-None-Match", etagSized)
	w2 := httptest.NewRecorder()
	s.router.ServeHTTP(w2, req2)
	if w2.Code != http.StatusNotModified || w2.Body.Len() != 0 || w2.Header().Get("Cache-Control") != "private, max-age=86400" {
		t.Fatalf("native sized 304 = %d len=%d", w2.Code, w2.Body.Len())
	}

	// Adversarial: carol (lib-b only) cannot read alice-primed cached cover
	// even presenting alice's exact ETag — must get 404, never 304 or image.
	for _, q := range []string{"?size=200", "?size=200&share=tok-forged", ""} {
		for _, inm := range []string{"", etagSized, etagDefault} {
			carolReq := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real"+q, nil)
			carolReq.AddCookie(carol)
			if inm != "" {
				carolReq.Header.Set("If-None-Match", inm)
			}
			cw := httptest.NewRecorder()
			s.router.ServeHTTP(cw, carolReq)
			if cw.Code != http.StatusNotFound {
				t.Fatalf("carol out-of-scope cover status = %d, want 404", cw.Code)
			}
			if cw.Header().Get("ETag") != "" || bytes.Contains(cw.Body.Bytes(), w.Body.Bytes()) || cw.Header().Get("Content-Type") == "image/jpeg" {
				t.Fatalf("carol received cached image or ETag leak: headers=%v", cw.Header())
			}
		}
	}

	// Anonymous callers: no token → 401 (never 304 even with valid ETag); bad token → 404.
	for _, tc := range []struct {
		path string
		want int
	}{
		{"/api/cover-art/ca-real?size=200", http.StatusUnauthorized},
		{"/api/cover-art/ca-real?size=200&share=nope", http.StatusNotFound},
	} {
		areq := httptest.NewRequest(http.MethodGet, tc.path, nil)
		areq.Header.Set("If-None-Match", etagSized)
		aw := httptest.NewRecorder()
		s.router.ServeHTTP(aw, areq)
		if aw.Code != tc.want || aw.Header().Get("ETag") != "" {
			t.Fatalf("anonymous %s: code=%d (want %d), etag=%q", tc.path, aw.Code, tc.want, aw.Header().Get("ETag"))
		}
	}

	// Valid share token on a linked playlist serves the SAME cached thumbnail,
	// proving policy resolution precedes cache lookup without breaking sharing.
	s.mustExec(t, `INSERT INTO playlists (id, name, owner_id, visibility, share_token, is_smart) VALUES
		('pl-cover-share', 'Share', 'user-alice', 'link', 'tok-cover', 0)`)
	s.mustExec(t, `INSERT INTO playlist_songs (playlist_id, song_id, position) VALUES ('pl-cover-share', 's-a1', 0)`)
	greq := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real?share=tok-cover&size=200", nil)
	gw := httptest.NewRecorder()
	s.router.ServeHTTP(gw, greq)
	if gw.Code != http.StatusOK || !bytes.Equal(gw.Body.Bytes(), w.Body.Bytes()) {
		t.Fatalf("valid share token must serve cover (code=%d)", gw.Code)
	}
	// Share token for a playlist that does NOT contain ca-real's songs → 404.
	s.mustExec(t, `INSERT INTO playlists (id, name, owner_id, visibility, share_token, is_smart) VALUES
		('pl-other-share', 'Other', 'user-carol', 'link', 'tok-other', 0)`)
	s.mustExec(t, `INSERT INTO playlist_songs (playlist_id, song_id, position) VALUES ('pl-other-share', 's-b1', 0)`)
	oreq := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real?share=tok-other&size=200", nil)
	oreq.Header.Set("If-None-Match", etagSized)
	ow := httptest.NewRecorder()
	s.router.ServeHTTP(ow, oreq)
	if ow.Code != http.StatusNotFound {
		t.Fatalf("foreign share token with cached ETag must be 404, got %d", ow.Code)
	}

	// Invalid size values ignored on native route too.
	for _, raw := range []string{"abc", "1.5", "0", "-10"} {
		ireq := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real?size="+raw, nil)
		ireq.AddCookie(alice)
		iw := httptest.NewRecorder()
		s.router.ServeHTTP(iw, ireq)
		if iw.Code != http.StatusOK || !bytes.Equal(iw.Body.Bytes(), pngData) {
			t.Fatalf("native size=%s must be ignored", raw)
		}
	}

	// Invalidation: re-link album cover to a new blob → new bytes and ETag.
	png2 := nativeCoverPNG(t, 1200, 800, color.RGBA{200, 20, 120, 255})
	s.mustExec(t, `INSERT INTO cover_arts (id, format, data, hash) VALUES ('ca-real-2', 'image/png', ?, 'h-real-2')`, png2)
	s.mustExec(t, `UPDATE albums SET cover_art_id = 'ca-real-2' WHERE id = 'al-a1'`)

	nreq := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real-2?size=200", nil)
	nreq.AddCookie(alice)
	nreq.Header.Set("If-None-Match", etagSized)
	nw := httptest.NewRecorder()
	s.router.ServeHTTP(nw, nreq)
	if nw.Code != http.StatusOK || nw.Header().Get("ETag") == etagSized {
		t.Fatalf("new cover_art_id must yield fresh ETag (code=%d)", nw.Code)
	}
	// Re-pointing an existing id's content also invalidates by content hash.
	s.mustExec(t, `UPDATE cover_arts SET data = ? WHERE id = 'ca-real-2'`, pngData)
	nreq2 := httptest.NewRequest(http.MethodGet, "/api/cover-art/ca-real-2?size=200", nil)
	nreq2.AddCookie(alice)
	nreq2.Header.Set("If-None-Match", nw.Header().Get("ETag"))
	nw2 := httptest.NewRecorder()
	s.router.ServeHTTP(nw2, nreq2)
	if nw2.Code != http.StatusOK || bytes.Equal(nw2.Body.Bytes(), nw.Body.Bytes()) {
		t.Fatalf("content change must invalidate thumbnail cache by content key (code=%d)", nw2.Code)
	}
}
