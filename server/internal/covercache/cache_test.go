package covercache

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/color"
	"image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func solidPNG(t *testing.T, w, h int, c color.Color) []byte {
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

func doWrite(c *Cache, r *http.Request, data []byte, ct string, size int, sizeOK bool) *httptest.ResponseRecorder {
	if r == nil {
		r = httptest.NewRequest(http.MethodGet, "/cover", nil)
	}
	w := httptest.NewRecorder()
	c.Write(w, r, data, ct, CacheControlPrivate, size, sizeOK)
	return w
}

func TestParseSize(t *testing.T) {
	cases := []struct {
		raw  string
		want int
		ok   bool
	}{
		{"", 0, false},
		{"abc", 0, false},
		{"200.5", 0, false},
		{"0", 0, false},
		{"-10", 0, false},
		{"10", 32, true},
		{"1", 32, true},
		{"32", 32, true},
		{"200", 200, true},
		{"1024", 1024, true},
		{"99999", 1024, true},
	}
	for _, tc := range cases {
		got, ok := ParseSize(tc.raw)
		if got != tc.want || ok != tc.ok {
			t.Errorf("ParseSize(%q) = (%d, %v), want (%d, %v)", tc.raw, got, ok, tc.want, tc.ok)
		}
	}
}

func TestETagAndIfNoneMatch(t *testing.T) {
	data := []byte("body")
	etag := ETag(data)
	if len(etag) != 66 || etag[0] != '"' || etag[65] != '"' {
		t.Fatalf("unexpected etag format %q", etag)
	}
	for _, tc := range []struct {
		h    string
		want bool
	}{
		{"", false},
		{etag, true},
		{"W/" + etag, true},
		{`"other", W/` + etag + ` `, true},
		{"*", true},
		{`"other"`, false},
		{`W/` + ETag([]byte("other")), false},
	} {
		if got := IfNoneMatch(tc.h, etag); got != tc.want {
			t.Errorf("IfNoneMatch(%q) = %v, want %v", tc.h, got, tc.want)
		}
	}
}

func TestWriteSizeOmittedKeepsOriginalBytesAndNoDiskFiles(t *testing.T) {
	dir := t.TempDir()
	c := New(Config{Dir: dir})
	src := solidPNG(t, 1200, 800, color.RGBA{200, 10, 10, 255})
	rec := doWrite(c, nil, src, "image/png", 0, false)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	if !bytes.Equal(rec.Body.Bytes(), src) {
		t.Fatal("size omitted must serve exact source bytes")
	}
	if ct := rec.Header().Get("Content-Type"); ct != "image/png" {
		t.Fatalf("content-type = %q", ct)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != CacheControlPrivate {
		t.Fatalf("cache-control = %q", cc)
	}
	if rec.Header().Get("ETag") != ETag(src) {
		t.Fatalf("etag = %q", rec.Header().Get("ETag"))
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 0 {
		t.Fatalf("original blobs must not be disk-cached, entries=%v err=%v", entries, err)
	}

	// 304 with exact, weak, list, and wildcard If-None-Match.
	for _, h := range []string{ETag(src), "W/" + ETag(src), `"x", ` + ETag(src), "*"} {
		r := httptest.NewRequest(http.MethodGet, "/cover", nil)
		r.Header.Set("If-None-Match", h)
		r304 := doWrite(c, r, src, "image/png", 0, false)
		if r304.Code != http.StatusNotModified || r304.Body.Len() != 0 {
			t.Fatalf("If-None-Match %q: code=%d bodyLen=%d", h, r304.Code, r304.Body.Len())
		}
		if r304.Header().Get("ETag") != ETag(src) || r304.Header().Get("Cache-Control") != CacheControlPrivate {
			t.Fatalf("304 missing headers: %v", r304.Header())
		}
		if r304.Header().Get("Content-Type") != "" {
			t.Fatalf("304 should not set Content-Type, got %q", r304.Header().Get("Content-Type"))
		}
	}
}

func TestWriteResizeDimensionsFormatsAndInvalidSize(t *testing.T) {
	c := New(Config{Dir: t.TempDir()})
	large := solidPNG(t, 1200, 800, color.RGBA{10, 120, 200, 255})

	for _, raw := range []string{"abc", "200.5", "0", "-4"} {
		sz, ok := ParseSize(raw)
		rec := doWrite(c, nil, large, "image/png", sz, ok)
		if !bytes.Equal(rec.Body.Bytes(), large) || rec.Header().Get("Content-Type") != "image/png" {
			t.Fatalf("invalid size %q must be ignored and serve original PNG", raw)
		}
	}

	// GIF source.
	gifImg := image.NewRGBA(image.Rect(0, 0, 90, 50))
	var gifBuf bytes.Buffer
	if err := gif.Encode(&gifBuf, gifImg, nil); err != nil {
		t.Fatal(err)
	}
	grec := doWrite(c, nil, gifBuf.Bytes(), "image/gif", 40, true)
	if cfg, err := jpeg.DecodeConfig(bytes.NewReader(grec.Body.Bytes())); err != nil || cfg.Width != 40 || cfg.Height != 22 {
		t.Fatalf("gif resize cfg=%+v err=%v (want 40x22)", cfg, err)
	}

	// WebP source (x/image/webp decode registered by covercache).
	webpBytes, err := base64.StdEncoding.DecodeString("UklGRlQAAABXRUJQVlA4IEgAAACwAwCdASo8ACgAPpFIoEwlpCMiIqgAsBIJZwDTUoAAFR+9CbTFAAD+7tPf/4DdfFtMv/9zgf9zgf9zgfxtQQfvYdrhmPRsAAA=")
	if err != nil {
		t.Fatal(err)
	}
	wsz, wok := ParseSize("30")
	wrec := doWrite(c, nil, webpBytes, "image/webp", wsz, wok)
	// 30 clamps to 32: 60x40 source → 32x21.
	if cfg, err := jpeg.DecodeConfig(bytes.NewReader(wrec.Body.Bytes())); err != nil || cfg.Width != 32 || cfg.Height != 21 {
		t.Fatalf("webp resize cfg=%+v err=%v (want 32x21)", cfg, err)
	}

	// Non-upscale: 100x100 source at size=200 stays 100x100 JPEG.
	small := solidPNG(t, 100, 100, color.RGBA{1, 2, 3, 255})
	srec := doWrite(c, nil, small, "image/png", 200, true)
	if srec.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("resized content-type = %q", srec.Header().Get("Content-Type"))
	}
	if cfg, err := jpeg.DecodeConfig(bytes.NewReader(srec.Body.Bytes())); err != nil || cfg.Width != 100 || cfg.Height != 100 {
		t.Fatalf("small source upscaled? cfg=%+v err=%v", cfg, err)
	}

	// Clamp high: 1200x800 at 99999 → 1024x683 (max dim == 1024).
	hsz, hok := ParseSize("99999")
	hrec := doWrite(c, nil, large, "image/png", hsz, hok)
	if cfg, err := jpeg.DecodeConfig(bytes.NewReader(hrec.Body.Bytes())); err != nil || cfg.Width != 1024 || cfg.Height != 683 {
		t.Fatalf("high clamp cfg=%+v err=%v (want 1024x683)", cfg, err)
	}

	// Undecodable source with size → graceful original fallback, nothing cached.
	garbage := []byte("fake-jpeg-bytes")
	gb := doWrite(c, nil, garbage, "image/jpeg", 200, true)
	if !bytes.Equal(gb.Body.Bytes(), garbage) || gb.Header().Get("ETag") != ETag(garbage) {
		t.Fatalf("undecodable source must fall back to original bytes, got %q", gb.Body.String())
	}
}

func TestDiskCacheHitSkipsEncoderAndCorruptEntryRegenerates(t *testing.T) {
	dir := t.TempDir()
	var encodes atomic.Int32
	c := New(Config{
		Dir: dir,
		EncodeJPEG: func(w io.Writer, m image.Image) error {
			encodes.Add(1)
			return jpeg.Encode(w, m, &jpeg.Options{Quality: JPEGQuality})
		},
	})
	src := solidPNG(t, 1200, 800, color.RGBA{20, 30, 40, 255})

	r1 := doWrite(c, nil, src, "image/png", 200, true)
	r2 := doWrite(c, nil, src, "image/png", 200, true)
	if encodes.Load() != 1 {
		t.Fatalf("encoder ran %d times, want 1 (disk cache hit must skip encode)", encodes.Load())
	}
	if !bytes.Equal(r1.Body.Bytes(), r2.Body.Bytes()) || r1.Header().Get("ETag") != r2.Header().Get("ETag") {
		t.Fatal("cache hit must return identical bytes and ETag")
	}
	// Cache hit + matching If-None-Match → 304.
	r304 := httptest.NewRequest(http.MethodGet, "/cover", nil)
	r304.Header.Set("If-None-Match", r1.Header().Get("ETag"))
	r304rec := doWrite(c, r304, src, "image/png", 200, true)
	if r304rec.Code != http.StatusNotModified || r304rec.Body.Len() != 0 || encodes.Load() != 1 {
		t.Fatalf("304 from cache: code=%d encodes=%d", r304rec.Code, encodes.Load())
	}

	// Corrupt the cached file → regenerated via encoder, identical bytes.
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || !strings.HasSuffix(entries[0].Name(), ".jpg") {
		t.Fatalf("expected one .jpg cache file, got %v err=%v", entries, err)
	}
	if err := os.WriteFile(filepath.Join(dir, entries[0].Name()), []byte("corrupt"), 0o644); err != nil {
		t.Fatal(err)
	}
	r3 := doWrite(c, nil, src, "image/png", 200, true)
	if encodes.Load() != 2 || !bytes.Equal(r1.Body.Bytes(), r3.Body.Bytes()) {
		t.Fatalf("corrupt cache entry not regenerated cleanly: encodes=%d", encodes.Load())
	}
}

func TestCacheBudgetEvictionBytesAndCount(t *testing.T) {
	// Entry-count budget + LRU mtime ordering.
	dir := t.TempDir()
	c := New(Config{Dir: dir, MaxEntries: 2, MaxBytes: 1 << 20})
	base := time.Now().Add(-time.Hour)
	setMT := func(key string, d time.Duration) {
		t.Helper()
		mt := base.Add(d)
		if err := os.Chtimes(c.path(key), mt, mt); err != nil {
			t.Fatalf("chtimes: %v", err)
		}
	}
	c.store("k0", []byte("jpeg-0"))
	setMT("k0", 0)
	c.store("k1", []byte("jpeg-1"))
	setMT("k1", time.Minute)
	c.store("k2", []byte("jpeg-2")) // 3rd entry triggers sweep of oldest (k0).
	if _, ok := func() ([]byte, bool) { b, err := os.ReadFile(c.path("k0")); return b, err == nil }(); ok {
		t.Fatal("oldest entry k0 should have been evicted by entry-count cap")
	}
	if _, err := os.Stat(c.path("k1")); err != nil {
		t.Fatal("k1 should survive")
	}
	// LRU touch on k1 makes k2 the older entry.
	setMT("k1", 2*time.Minute)
	setMT("k2", time.Minute)
	c.store("k3", []byte("jpeg-3"))
	if _, err := os.Stat(c.path("k2")); !os.IsNotExist(err) {
		t.Fatal("k2 (older mtime) should be evicted once k1 was touched newer")
	}
	if _, err := os.Stat(c.path("k1")); err != nil {
		t.Fatal("touched k1 must survive")
	}

	// Byte budget: exact sizes computed from real encoded JPEGs; cap fits the
	// two smallest entries so at least one fits and never more than two.
	dir2 := t.TempDir()
	enc := New(Config{})
	sources := make([][]byte, 4)
	sizes := make([]int64, 4)
	for i := range sources {
		sources[i], _ = enc.resizeJPEG(noisePNG(t, 200, 200, i+1), 180)
		sizes[i] = int64(len(sources[i]))
	}
	idxSorted := []int{0, 1, 2, 3}
	sort.Slice(idxSorted, func(i, j int) bool { return sizes[idxSorted[i]] < sizes[idxSorted[j]] })
	sumTwoLargest := sizes[idxSorted[0]] + sizes[idxSorted[1]]

	c2 := New(Config{Dir: dir2, MaxBytes: sumTwoLargest, MaxEntries: 4096})
	for i := 0; i < 4; i++ {
		k := fmt.Sprintf("b%d", i)
		c2.store(k, sources[i])
		setMT2(t, c2, k, base.Add(time.Duration(i)*time.Minute))
	}
	entries, err := os.ReadDir(dir2)
	if err != nil {
		t.Fatal(err)
	}
	var total int64
	files := 0
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".jpg") {
			info, _ := e.Info()
			total += info.Size()
			files++
		}
	}
	if total > sumTwoLargest {
		t.Fatalf("byte cap exceeded: total=%d cap=%d", total, sumTwoLargest)
	}
	if files == 0 || files > 2 {
		t.Fatalf("byte cap should retain at most 2 fitting entries, got %d", files)
	}
}

func setMT2(t *testing.T, c *Cache, key string, mt time.Time) {
	t.Helper()
	// Only touch files still present after eviction.
	if err := os.Chtimes(c.path(key), mt, mt); err != nil && !os.IsNotExist(err) {
		t.Fatalf("chtimes: %v", err)
	}
}

// noisePNG builds an incompressible image so JPEG output exceeds 1 KB.
func noisePNG(t *testing.T, w, h, seed int) []byte {
	t.Helper()
	m := image.NewRGBA(image.Rect(0, 0, w, h))
	x := uint32(seed*7919 + 1)
	for y := 0; y < h; y++ {
		for xx := 0; xx < w; xx++ {
			x = x*1664525 + 1013904223
			m.SetRGBA(xx, y, color.RGBA{uint8(x >> 24), uint8(x >> 16), uint8(x >> 8), 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, m); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestCacheDirUnavailableOrBrokenStillServes200(t *testing.T) {
	tmp := t.TempDir()
	blockerFile := filepath.Join(tmp, "blocker")
	if err := os.WriteFile(blockerFile, []byte("file"), 0o644); err != nil {
		t.Fatal(err)
	}
	// Dir nested under a regular file → MkdirAll fails (works as root too).
	c := New(Config{Dir: filepath.Join(blockerFile, "covers")})
	src := solidPNG(t, 300, 200, color.RGBA{50, 60, 70, 255})
	rec := doWrite(c, nil, src, "image/png", 100, true)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("unwritable cache dir must still serve resized JPEG, code=%d ct=%s", rec.Code, rec.Header().Get("Content-Type"))
	}

	// Dir valid at New, then broken before store → store fails gracefully, still 200.
	c2 := New(Config{Dir: filepath.Join(tmp, "cache")})
	if err := os.RemoveAll(c2.dir); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(c2.dir, []byte("now a file"), 0o644); err != nil {
		t.Fatal(err)
	}
	rec2 := doWrite(c2, nil, src, "image/png", 120, true)
	if rec2.Code != http.StatusOK || len(rec2.Body.Bytes()) == 0 {
		t.Fatalf("store failure must degrade to memory response, code=%d", rec2.Code)
	}
}

func TestOrphanTempCleanupAndConcurrentWrites(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{".tmp-orphan", "leftover.tmp"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("partial"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "keep.txt"), []byte("keep"), 0o644); err != nil {
		t.Fatal(err)
	}
	c := New(Config{Dir: dir})
	if _, err := os.Stat(filepath.Join(dir, ".tmp-orphan")); !os.IsNotExist(err) {
		t.Fatal(".tmp-* orphan was not cleaned")
	}
	if _, err := os.Stat(filepath.Join(dir, "leftover.tmp")); !os.IsNotExist(err) {
		t.Fatal("*.tmp orphan was not cleaned")
	}
	if _, err := os.Stat(filepath.Join(dir, "keep.txt")); err != nil {
		t.Fatal("non-temp file must not be removed")
	}

	src := solidPNG(t, 400, 200, color.RGBA{11, 22, 33, 255})
	want := doWrite(c, nil, src, "image/png", 150, true).Body.Bytes()
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			rec := doWrite(c, nil, src, "image/png", 150, true)
			if !bytes.Equal(rec.Body.Bytes(), want) {
				t.Errorf("concurrent response bytes differ")
			}
		}()
	}
	wg.Wait()
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".tmp-") {
			t.Fatalf("leftover temp file %s after concurrent writes", e.Name())
		}
	}
}
