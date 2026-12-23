package opensubsonic

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/covercache"
	"github.com/miquelrosell99/sonarly/server/internal/db"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playback"
	"github.com/miquelrosell99/sonarly/server/internal/modules/players"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playlists"
	"github.com/miquelrosell99/sonarly/server/internal/modules/users"
)

func newCoverTestApp(t *testing.T, cache *covercache.Cache) *testApp {
	t.Helper()
	database, err := db.OpenInMemory(context.Background())
	if err != nil {
		t.Fatalf("open test db: %v", err)
	}
	t.Cleanup(func() { database.Close() })
	store := auth.NewStore(database)
	mw := auth.NewMiddleware(store, database, testSecret, false)
	svc := playback.NewService(database, playback.Options{FFmpegPath: "ffmpeg"}, nil, nil)
	tracker := players.NewTracker()
	playlistSvc := playlists.NewService(database, playlists.NewPolicy())
	usersSvc := users.NewService(database, store, testSecret, t.TempDir())
	opts := []Option{WithUsersService(usersSvc)}
	if cache != nil {
		opts = append(opts, WithCoverCache(cache))
	}
	h := NewHandler(database, mw, testSecret, "/music", svc, tracker, playlistSvc, opts...)
	r := chi.NewRouter()
	h.Routes(r)
	return &testApp{db: database, store: store, router: r, playback: svc, tracker: tracker, playlists: playlistSvc, users: usersSvc}
}

func coverPNG(t *testing.T, w, h int, c color.Color) []byte {
	t.Helper()
	m := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			m.Set(x, y, c)
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, m); err != nil {
		t.Fatalf("png encode: %v", err)
	}
	return buf.Bytes()
}

func countJPGFiles(t *testing.T, dir string) int {
	t.Helper()
	matches, err := filepath.Glob(filepath.Join(dir, "*.jpg"))
	if err != nil {
		t.Fatal(err)
	}
	return len(matches)
}

func TestRestCoverSizeETagAndCacheHit(t *testing.T) {
	dir := t.TempDir()
	var encodes atomic.Int32
	cache := covercache.New(covercache.Config{
		Dir: dir,
		EncodeJPEG: func(w io.Writer, m image.Image) error {
			encodes.Add(1)
			return jpeg.Encode(w, m, &jpeg.Options{Quality: covercache.JPEGQuality})
		},
	})
	app := newCoverTestApp(t, cache)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	pngData := coverPNG(t, 1200, 800, color.RGBA{40, 100, 180, 255})
	app.seedCoverArt(t, "ca-real-png", "image/png", pngData)
	app.exec(t, `UPDATE albums SET cover_art_id = 'ca-real-png' WHERE id = ?`, c.AlAbbey)
	baseURL := "/rest/getCoverArt.view"

	// Size absent: exact original bytes + format, ETag, Cache-Control, no disk entry.
	rec := app.get(t, authedURL(baseURL, "&id=ca-real-png"), nil)
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), pngData) {
		t.Fatalf("size omitted must return original PNG bytes (code=%d len=%d)", rec.Code, rec.Body.Len())
	}
	if ct := rec.Header().Get("Content-Type"); ct != "image/png" {
		t.Fatalf("content-type = %q", ct)
	}
	cc := rec.Header().Get("Cache-Control")
	etagDefault := rec.Header().Get("ETag")
	if cc != coverArtCacheControl || etagDefault != covercache.ETag(pngData) {
		t.Fatalf("headers cc=%q etag=%q", cc, etagDefault)
	}

	for _, inm := range []string{etagDefault, "W/" + etagDefault, `"other", ` + etagDefault, "*"} {
		r304 := app.get(t, authedURL(baseURL, "&id=ca-real-png"), map[string]string{"If-None-Match": inm})
		if r304.Code != http.StatusNotModified || r304.Body.Len() != 0 {
			t.Fatalf("If-None-Match %q → code=%d bodyLen=%d, want 304 empty", inm, r304.Code, r304.Body.Len())
		}
		if r304.Header().Get("ETag") != etagDefault || r304.Header().Get("Cache-Control") != coverArtCacheControl {
			t.Fatalf("304 headers not preserved: %v", r304.Header())
		}
	}
	miss := app.get(t, authedURL(baseURL, "&id=ca-real-png"), map[string]string{"If-None-Match": `"different"`})
	if miss.Code != http.StatusOK || !bytes.Equal(miss.Body.Bytes(), pngData) {
		t.Fatalf("mismatched If-None-Match must serve 200 full bytes, got %d", miss.Code)
	}
	if n := countJPGFiles(t, dir); n != 0 {
		t.Fatalf("size-omitted requests must not write disk cache files, found %d", n)
	}

	// size=200 → fit-downscaled JPEG q85 (200x133) and cached on disk.
	s1 := app.get(t, authedURL(baseURL, "&id=ca-real-png&size=200"), nil)
	if s1.Code != http.StatusOK || s1.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("size=200 status=%d ct=%q", s1.Code, s1.Header().Get("Content-Type"))
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(s1.Body.Bytes()))
	if err != nil || cfg.Width != 200 || cfg.Height != 133 {
		t.Fatalf("size=200 dims=%+v err=%v (want 200x133)", cfg, err)
	}
	etagSized := s1.Header().Get("ETag")
	if etagSized != covercache.ETag(s1.Body.Bytes()) || etagSized == etagDefault {
		t.Fatalf("sized etag=%q default=%q", etagSized, etagDefault)
	}
	s2 := app.get(t, authedURL(baseURL, "&id=ca-real-png&size=200"), nil)
	if !bytes.Equal(s1.Body.Bytes(), s2.Body.Bytes()) || encodes.Load() != 1 {
		t.Fatalf("cache hit must serve identical bytes without re-encoding (encodes=%d)", encodes.Load())
	}
	if n := countJPGFiles(t, dir); n != 1 {
		t.Fatalf("expected 1 cached thumbnail file, got %d", n)
	}
	// Cross-size ETag does NOT match resized representation.
	cross := app.get(t, authedURL(baseURL, "&id=ca-real-png&size=200"), map[string]string{"If-None-Match": etagDefault})
	if cross.Code != http.StatusOK {
		t.Fatalf("default ETag must not match size=200 representation, got %d", cross.Code)
	}
	sized304 := app.get(t, authedURL(baseURL, "&id=ca-real-png&size=200"), map[string]string{"If-None-Match": "W/" + etagSized})
	if sized304.Code != http.StatusNotModified || sized304.Body.Len() != 0 {
		t.Fatalf("sized 304 = %d len=%d", sized304.Code, sized304.Body.Len())
	}

	// Clamp and invalid rules.
	for _, tc := range []struct {
		q       string
		wantW   int
		wantH   int
		origPNG bool
	}{
		{"&size=10", 32, 21, false},
		{"&size=99999", 1024, 683, false},
		{"&size=abc", 0, 0, true},
		{"&size=200.5", 0, 0, true},
		{"&size=0", 0, 0, true},
		{"&size=-5", 0, 0, true},
	} {
		r := app.get(t, authedURL(baseURL, "&id=ca-real-png"+tc.q), nil)
		if tc.origPNG {
			if !bytes.Equal(r.Body.Bytes(), pngData) || r.Header().Get("Content-Type") != "image/png" {
				t.Fatalf("%s must serve original PNG", tc.q)
			}
			continue
		}
		got, err := jpeg.DecodeConfig(bytes.NewReader(r.Body.Bytes()))
		if err != nil || got.Width != tc.wantW || got.Height != tc.wantH {
			t.Fatalf("%s dims=%+v err=%v (want %dx%d)", tc.q, got, err, tc.wantW, tc.wantH)
		}
	}

	// Artist local file tier with size + ETag, and external 302 bypass unchanged.
	artistImg := filepath.Join(t.TempDir(), "artist.png")
	if err := os.WriteFile(artistImg, pngData, 0o644); err != nil {
		t.Fatal(err)
	}
	app.exec(t, `UPDATE artists SET artist_image_local_path = ? WHERE id = ?`, artistImg, c.ArBeatles)
	ar := app.get(t, authedURL(baseURL, "&id="+c.ArBeatles+"&size=128"), nil)
	if cfg, err := jpeg.DecodeConfig(bytes.NewReader(ar.Body.Bytes())); err != nil || cfg.Width != 128 || ar.Header().Get("ETag") == "" {
		t.Fatalf("artist local resize cfg=%+v etag=%q err=%v", cfg, ar.Header().Get("ETag"), err)
	}

	app.exec(t, `UPDATE artists SET artist_image_url = 'https://example.com/bowie.jpg' WHERE id = ?`, c.ArBowie)
	redir := app.get(t, authedURL(baseURL, "&id="+c.ArBowie+"&size=200"), nil)
	if redir.Code != http.StatusFound || redir.Header().Get("Location") != "https://example.com/bowie.jpg" {
		t.Fatalf("external redirect with size must pass 302 through unchanged: %d %q", redir.Code, redir.Header().Get("Location"))
	}
	if redir.Header().Get("ETag") != "" {
		t.Fatal("302 external redirect must not carry an ETag")
	}
}

func TestRestCoverScopeBeforeCacheAdversarial(t *testing.T) {
	dir := t.TempDir()
	cache := covercache.New(covercache.Config{Dir: dir})
	app := newCoverTestApp(t, cache)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	pngData := coverPNG(t, 500, 500, color.RGBA{180, 20, 30, 255})
	app.seedCoverArt(t, "ca-secret", "image/png", pngData)
	app.exec(t, `UPDATE albums SET cover_art_id = 'ca-secret' WHERE id = ?`, c.AlAbbey)
	app.exec(t, `UPDATE songs SET cover_art_id = 'ca-secret' WHERE id = ?`, c.SAbbey1)

	// Mallory has ONLY lib-b scope; lib-a content is out of scope.
	app.seedUser(t, "user-mallory", "mallory", "mallorypass", false)
	app.assignLibrary(t, "user-mallory", c.LibB)

	ids := []string{"ca-secret", c.SAbbey1, c.AlAbbey}
	etags := map[string]string{}
	for _, id := range ids {
		rec := app.get(t, authedURL("/rest/getCoverArt.view", "&id="+id+"&size=200"), nil)
		if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/jpeg" {
			t.Fatalf("alice prime %s failed: %d", id, rec.Code)
		}
		etags[id] = rec.Header().Get("ETag")
	}
	primedCount := countJPGFiles(t, dir)

	for _, id := range ids {
		for _, inm := range []string{"", etags[id]} {
			hdrs := map[string]string{}
			if inm != "" {
				hdrs["If-None-Match"] = inm
			}
			rec := app.get(t, authedURLAs("mallory", "mallorypass", "/rest/getCoverArt.view", "&id="+id+"&size=200"), hdrs)
			if rec.Code != http.StatusOK {
				t.Fatalf("mallory HTTP status = %d (envelope must be HTTP 200)", rec.Code)
			}
			assertFailed(t, rec, CodeForbidden)
			if rec.Header().Get("ETag") != "" {
				t.Fatalf("out-of-scope response leaked ETag for %s", id)
			}
			if ct := rec.Header().Get("Content-Type"); strings.HasPrefix(ct, "image/") {
				t.Fatalf("out-of-scope response leaked image Content-Type %q", ct)
			}
		}
	}
	if after := countJPGFiles(t, dir); after != primedCount {
		t.Fatalf("out-of-scope requests must not add cache files: before=%d after=%d", primedCount, after)
	}

	// Nonexistent id with a valid cached ETag → 70, never 304.
	rec := app.get(t, authedURL("/rest/getCoverArt.view", "&id=nope&size=200"), map[string]string{"If-None-Match": etags["ca-secret"]})
	assertFailed(t, rec, CodeForbidden)
}

func TestRestCoverEmbeddedPictureScopeBeforeCache(t *testing.T) {
	cache := covercache.New(covercache.Config{Dir: t.TempDir()})
	app := newCoverTestApp(t, cache)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	app.seedFileSong(t, c, c.SAbbey1, "spike.mp3")
	app.seedUser(t, "user-mallory", "mallory", "mallorypass", false)
	app.assignLibrary(t, "user-mallory", c.LibB)

	prime := app.get(t, authedURL("/rest/getCoverArt.view", "&id="+c.SAbbey1+"&size=96"), nil)
	if prime.Code != http.StatusOK || prime.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("embedded picture size prime failed: %d %q", prime.Code, prime.Header().Get("Content-Type"))
	}
	etag := prime.Header().Get("ETag")
	for _, inm := range []string{"", etag} {
		hdrs := map[string]string{}
		if inm != "" {
			hdrs["If-None-Match"] = inm
		}
		rec := app.get(t, authedURLAs("mallory", "mallorypass", "/rest/getCoverArt.view", "&id="+c.SAbbey1+"&size=96"), hdrs)
		assertFailed(t, rec, CodeForbidden)
	}
}

func TestRestCoverPlaylistMosaicSizeETagAndScope(t *testing.T) {
	cache := covercache.New(covercache.Config{Dir: t.TempDir()})
	app := newCoverTestApp(t, cache)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	red := solidJPEG(t, color.RGBA{200, 30, 30, 255})
	app.seedCoverArt(t, "ca-m1", "image/jpeg", red)
	app.exec(t, `UPDATE albums SET cover_art_id = 'ca-m1' WHERE id = ?`, c.AlAbbey)
	app.seedPlaylist(t, "pl-m-thumb", "Thumb", testUserID, "private", c.SAbbey1)

	// Owner gets resized 128x128 mosaic JPEG with ETag and 304.
	ownerRec := app.get(t, authedURL("/rest/getCoverArt.view", "&id=pl-m-thumb&size=128"), nil)
	if ownerRec.Code != http.StatusOK {
		t.Fatalf("owner mosaic status = %d", ownerRec.Code)
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(ownerRec.Body.Bytes()))
	if err != nil || cfg.Width != 128 || cfg.Height != 128 {
		t.Fatalf("mosaic size=128 dims=%+v err=%v", cfg, err)
	}
	etag := ownerRec.Header().Get("ETag")
	r304 := app.get(t, authedURL("/rest/getCoverArt.view", "&id=pl-m-thumb&size=128"), map[string]string{"If-None-Match": etag})
	if r304.Code != http.StatusNotModified || r304.Body.Len() != 0 {
		t.Fatalf("mosaic 304 = %d len=%d", r304.Code, r304.Body.Len())
	}

	// Size omitted on mosaic keeps original 512x512 render.
	full := app.get(t, authedURL("/rest/getCoverArt.view", "&id=pl-m-thumb"), nil)
	fcfg, err := jpeg.DecodeConfig(bytes.NewReader(full.Body.Bytes()))
	if err != nil || fcfg.Width != 512 || fcfg.Height != 512 {
		t.Fatalf("default mosaic must stay 512x512, got %+v err=%v", fcfg, err)
	}

	// Another user without playlist access gets code 70, never cached bytes or 304.
	app.seedUser(t, "user-mallory", "mallory", "mallorypass", false)
	app.assignLibrary(t, "user-mallory", c.LibB)
	for _, inm := range []string{"", etag} {
		hdrs := map[string]string{}
		if inm != "" {
			hdrs["If-None-Match"] = inm
		}
		rec := app.get(t, authedURLAs("mallory", "mallorypass", "/rest/getCoverArt.view", "&id=pl-m-thumb&size=128"), hdrs)
		assertFailed(t, rec, CodeForbidden)
		if rec.Header().Get("ETag") != "" {
			t.Fatal("unauthorized mosaic request leaked ETag")
		}
	}
}

func TestRestCoverInvalidationOnCoverReplacement(t *testing.T) {
	cache := covercache.New(covercache.Config{Dir: t.TempDir()})
	app := newCoverTestApp(t, cache)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	redPNG := coverPNG(t, 300, 200, color.RGBA{220, 20, 20, 255})
	app.seedCoverArt(t, "ca-v1", "image/png", redPNG)
	app.exec(t, `UPDATE albums SET cover_art_id = 'ca-v1' WHERE id = ?`, c.AlAbbey)

	before := app.get(t, authedURL("/rest/getCoverArt.view", "&id=al-abbey&size=200"), nil)
	beforeOrig := app.get(t, authedURL("/rest/getCoverArt.view", "&id=al-abbey"), nil)

	bluePNG := coverPNG(t, 300, 200, color.RGBA{20, 20, 220, 255})
	app.seedCoverArt(t, "ca-v2", "image/png", bluePNG)
	app.exec(t, `UPDATE albums SET cover_art_id = 'ca-v2' WHERE id = ?`, c.AlAbbey)

	after := app.get(t, authedURL("/rest/getCoverArt.view", "&id=al-abbey&size=200"), map[string]string{"If-None-Match": before.Header().Get("ETag")})
	if after.Code != http.StatusOK || bytes.Equal(after.Body.Bytes(), before.Body.Bytes()) {
		t.Fatalf("cover replacement must serve new resized bytes (code=%d)", after.Code)
	}
	if after.Header().Get("ETag") == before.Header().Get("ETag") {
		t.Fatal("cover replacement must produce a different ETag")
	}
	afterOrig := app.get(t, authedURL("/rest/getCoverArt.view", "&id=al-abbey"), map[string]string{"If-None-Match": beforeOrig.Header().Get("ETag")})
	if afterOrig.Code != http.StatusOK || !bytes.Equal(afterOrig.Body.Bytes(), bluePNG) {
		t.Fatal("size-omitted request after cover replacement must serve new original PNG")
	}
	img, err := jpeg.Decode(bytes.NewReader(after.Body.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	r, _, b, _ := img.At(10, 10).RGBA()
	if b <= r {
		t.Fatalf("expected blue replacement cover, got r=%d b=%d", r, b)
	}
}
