// Package covercache implements bounded cover-thumbnail resizing, a
// content-keyed disk cache for resized JPEGs, and ETag/If-None-Match
// negotiation shared by the native and OpenSubsonic cover endpoints.
// Callers MUST complete authorization and source resolution before calling
// Write so a cache hit can never bypass scope or share-token checks.
package covercache

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"image"
	_ "image/gif"
	"image/jpeg"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	MinSize             = 32
	MaxSize             = 1024
	DefaultMaxBytes     = 256 << 20
	DefaultMaxEntries   = 4096
	JPEGQuality         = 85
	CacheControlPrivate = "private, max-age=86400"
)

type Config struct {
	// Dir is the cache directory (typically <DataDir>/cache/covers). Empty
	// disables disk caching while keeping resize and ETag support.
	Dir        string
	MaxBytes   int64
	MaxEntries int
	Logger     *slog.Logger
	EncodeJPEG func(w io.Writer, m image.Image) error
}

type Cache struct {
	dir        string
	maxBytes   int64
	maxEntries int
	log        *slog.Logger
	encodeJPEG func(io.Writer, image.Image) error
	mu         sync.Mutex
}

func New(cfg Config) *Cache {
	maxBytes := cfg.MaxBytes
	if maxBytes <= 0 {
		maxBytes = DefaultMaxBytes
	}
	maxEntries := cfg.MaxEntries
	if maxEntries <= 0 {
		maxEntries = DefaultMaxEntries
	}
	enc := cfg.EncodeJPEG
	if enc == nil {
		enc = func(w io.Writer, m image.Image) error {
			return jpeg.Encode(w, m, &jpeg.Options{Quality: JPEGQuality})
		}
	}
	logger := cfg.Logger
	if logger == nil {
		logger = slog.Default()
	}
	c := &Cache{
		maxBytes:   maxBytes,
		maxEntries: maxEntries,
		log:        logger,
		encodeJPEG: enc,
	}
	if cfg.Dir == "" {
		return c
	}
	if err := os.MkdirAll(cfg.Dir, 0o755); err != nil {
		logger.Warn("cover cache directory unavailable; serving covers without disk cache", "dir", cfg.Dir, "error", err)
		return c
	}
	c.dir = cfg.Dir
	c.cleanTempFiles()
	return c
}

// ParseSize parses the optional size query parameter: positive integers
// clamp to [32, 1024]; absent, non-numeric, non-integer, or <= 0 values are
// ignored (false) and keep the original response bytes.
func ParseSize(raw string) (int, bool) {
	if raw == "" {
		return 0, false
	}
	n, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || n <= 0 {
		return 0, false
	}
	if n < MinSize {
		return MinSize, true
	}
	if n > MaxSize {
		return MaxSize, true
	}
	return n, true
}

// ETag returns the strong ETag (quoted lowercase SHA-256 hex of body bytes).
func ETag(data []byte) string {
	sum := sha256.Sum256(data)
	return `"` + hex.EncodeToString(sum[:]) + `"`
}

// IfNoneMatch reports whether the If-None-Match header value matches etag
// under RFC 7232 weak comparison (comma-separated tags, optional W/, `*`).
func IfNoneMatch(header, etag string) bool {
	if strings.TrimSpace(header) == "" {
		return false
	}
	for _, part := range strings.Split(header, ",") {
		tag := strings.TrimSpace(part)
		if tag == "*" {
			return true
		}
		tag = strings.TrimPrefix(tag, "W/")
		if tag == etag {
			return true
		}
	}
	return false
}

// Write serves one already-authorized source image. When sizeOK is false the
// original bytes and content type are served unchanged (never disk-cached);
// when sizeOK is true the source is fit-downscaled into JPEG q85 without
// upscaling and cached on disk by content hash + size. Disk failures always
// degrade to in-memory serving. cacheControl defaults to private day cache.
func (c *Cache) Write(w http.ResponseWriter, r *http.Request, data []byte, contentType, cacheControl string, size int, sizeOK bool) {
	if cacheControl == "" {
		cacheControl = CacheControlPrivate
	}
	body, ct := data, contentType
	if sizeOK {
		key := c.key(data, size)
		if cached, ok := c.load(key); ok {
			c.touch(key)
			c.writeResponse(w, r, cached, "image/jpeg", cacheControl)
			return
		}
		if resized, ok := c.resizeJPEG(data, size); ok {
			body, ct = resized, "image/jpeg"
			c.store(key, resized)
		}
	}
	c.writeResponse(w, r, body, ct, cacheControl)
}

func (c *Cache) writeResponse(w http.ResponseWriter, r *http.Request, body []byte, contentType, cacheControl string) {
	etag := ETag(body)
	w.Header().Set("Cache-Control", cacheControl)
	w.Header().Set("ETag", etag)
	if IfNoneMatch(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(body)
	}
}

func (c *Cache) key(data []byte, size int) string {
	sum := sha256.Sum256(data)
	h := sha256.Sum256([]byte(hex.EncodeToString(sum[:]) + "|" + strconv.Itoa(size)))
	return hex.EncodeToString(h[:])
}

func (c *Cache) path(key string) string {
	return filepath.Join(c.dir, key+".jpg")
}

func (c *Cache) load(key string) ([]byte, bool) {
	if c.dir == "" {
		return nil, false
	}
	p := c.path(key)
	b, err := os.ReadFile(p)
	if err != nil || len(b) == 0 {
		return nil, false
	}
	if _, err := jpeg.DecodeConfig(bytes.NewReader(b)); err != nil {
		_ = os.Remove(p)
		return nil, false
	}
	return b, true
}

func (c *Cache) touch(key string) {
	if c.dir == "" {
		return
	}
	now := time.Now()
	_ = os.Chtimes(c.path(key), now, now)
}

func (c *Cache) resizeJPEG(data []byte, size int) ([]byte, bool) {
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, false
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= 0 || h <= 0 {
		return nil, false
	}
	tw, th := targetDims(w, h, size)
	dst := image.NewRGBA(image.Rect(0, 0, tw, th))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Over, nil)
	var buf bytes.Buffer
	if err := c.encodeJPEG(&buf, dst); err != nil {
		return nil, false
	}
	return buf.Bytes(), true
}

func targetDims(w, h, size int) (int, int) {
	if w <= size && h <= size {
		return w, h
	}
	if w >= h {
		nh := (h*size + w/2) / w
		if nh < 1 {
			nh = 1
		}
		return size, nh
	}
	nw := (w*size + h/2) / h
	if nw < 1 {
		nw = 1
	}
	return nw, size
}

func (c *Cache) store(key string, data []byte) {
	if c.dir == "" {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()

	final := c.path(key)
	tmp, err := os.CreateTemp(c.dir, ".tmp-*")
	if err != nil {
		c.log.Warn("cover cache write failed; serving uncached thumbnail", "error", err)
		return
	}
	tmpName := tmp.Name()
	defer func() {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
	}()
	if _, err := tmp.Write(data); err != nil {
		c.log.Warn("cover cache write failed; serving uncached thumbnail", "error", err)
		return
	}
	if err := tmp.Close(); err != nil {
		c.log.Warn("cover cache write failed; serving uncached thumbnail", "error", err)
		return
	}
	if err := os.Rename(tmpName, final); err != nil {
		c.log.Warn("cover cache rename failed; serving uncached thumbnail", "error", err)
		return
	}
	c.sweep()
}

type entryInfo struct {
	path  string
	size  int64
	mtime time.Time
	name  string
}

// sweep evicts least-recently-used entries (oldest mtime first) until both
// budgets are satisfied. Caller holds c.mu; only runs on cache insert.
func (c *Cache) sweep() {
	entries, err := os.ReadDir(c.dir)
	if err != nil {
		return
	}
	items := make([]entryInfo, 0, len(entries))
	var total int64
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".jpg") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		items = append(items, entryInfo{path: filepath.Join(c.dir, e.Name()), size: info.Size(), mtime: info.ModTime(), name: e.Name()})
		total += info.Size()
	}
	if total <= c.maxBytes && int64(len(items)) <= int64(c.maxEntries) {
		return
	}
	sort.Slice(items, func(i, j int) bool {
		if !items[i].mtime.Equal(items[j].mtime) {
			return items[i].mtime.Before(items[j].mtime)
		}
		return items[i].name < items[j].name
	})
	count := int64(len(items))
	for _, it := range items {
		if total <= c.maxBytes && count <= int64(c.maxEntries) {
			break
		}
		if err := os.Remove(it.path); err == nil || os.IsNotExist(err) {
			total -= it.size
			count--
		}
	}
}

func (c *Cache) cleanTempFiles() {
	entries, err := os.ReadDir(c.dir)
	if err != nil {
		return
	}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		if strings.HasPrefix(name, ".tmp-") || strings.HasSuffix(name, ".tmp") {
			_ = os.Remove(filepath.Join(c.dir, name))
		}
	}
}
