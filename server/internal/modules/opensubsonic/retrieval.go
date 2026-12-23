package opensubsonic

import (
	"context"
	"database/sql"
	"encoding/xml"
	"errors"
	"image"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/miquelrosell99/sonarly/server/internal/audio"
	"github.com/miquelrosell99/sonarly/server/internal/covercache"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playback"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playlists"
	"github.com/miquelrosell99/sonarly/server/internal/modules/users"
)

// Retrieval group payloads (retired routes/retrieval.ts, quirks doc R group).

// coverArtCacheControl is the old immutable-by-id caching header (R7).
const coverArtCacheControl = "private, max-age=86400"

type lyricsBody struct {
	Value  string `xml:",chardata" json:"value"`
	Artist string `xml:"artist,attr,omitempty" json:"artist,omitempty"`
	Title  string `xml:"title,attr,omitempty" json:"title,omitempty"`
}

type lyricsPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	Lyrics lyricsBody `xml:"lyrics" json:"lyrics"`
}

type internetRadioStationsBody struct {
	InternetRadioStation []string `xml:"internetRadioStation" json:"internetRadioStation"`
}

type internetRadioStationsPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	InternetRadioStations internetRadioStationsBody `xml:"internetRadioStations" json:"internetRadioStations"`
}

type podcastsBody struct {
	Channel []string `xml:"channel" json:"channel"`
}

type podcastsPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	Podcasts podcastsBody `xml:"podcasts" json:"podcasts"`
}

type newestPodcastsBody struct {
	Episode []string `xml:"episode" json:"episode"`
}

type newestPodcastsPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	NewestPodcasts newestPodcastsBody `xml:"newestPodcasts" json:"newestPodcasts"`
}

// notFoundPlain answers the binary-endpoint 404 the retired server sent on missing /
// out-of-scope ids (R1): plain text, no envelope.
func notFoundPlain(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusNotFound)
	w.Write([]byte("Not found"))
}

// stream/download share the old retrieval flow with the streaming half
// delegated to the playback StreamingService (P5): this handler only maps
// the adapter-boundary error contract (R1/R3), the service owns liveness,
// scope, transcode decision, ranges and the body.
func (h *Handler) stream(w http.ResponseWriter, r *http.Request) {
	h.streamOrDownload(w, r, false)
}

func (h *Handler) download(w http.ResponseWriter, r *http.Request) {
	h.streamOrDownload(w, r, true)
}

func (h *Handler) streamOrDownload(w http.ResponseWriter, r *http.Request, download bool) {
	id, _ := auth.IdentityFrom(r.Context())
	songID := r.URL.Query().Get("id")
	if songID == "" {
		notFoundPlain(w)
		return
	}
	filePath, active, ok := h.probeSong(r.Context(), songID)
	if !ok {
		// R1: missing id → plain-text 404, no envelope.
		notFoundPlain(w)
		return
	}
	scope, err := library.GetScope(r.Context(), h.db, id.UserID, id.IsAdmin)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	inScope, err := library.IsSongInScope(r.Context(), h.db, scope, songID)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	if !inScope {
		// R1: out-of-scope → plain-text 404 (ids cannot be probed).
		notFoundPlain(w)
		return
	}
	if !active {
		// the Go server deviation surfaced at the boundary: the playback service
		// refuses inactive songs (S2 sign-off S5 — the retired server silently streamed
		// them); the Subsonic contract answers the data-not-found code.
		Error(w, r, CodeForbidden, "Data not found")
		return
	}
	if _, err := os.Stat(filePath); err != nil {
		// R3: vanished between index and request → enveloped 70.
		Error(w, r, CodeForbidden, "Data not found")
		return
	}

	var requested int
	var hasRequested bool
	if raw := r.URL.Query().Get("maxBitRate"); raw != "" {
		requested, hasRequested = playback.ParseMaxBitRate(raw)
	}
	err = h.playback.Stream(w, r, id, songID, playback.StreamOptions{
		Requested:          requested,
		HasRequested:       hasRequested,
		Download:           download,
		Preload:            playback.PreloadParam(r.URL.Query().Get("preload")),
		FailClosed:         playback.TranscodeFailClosed(r.URL.Query().Get("transcodeFallback")),
		Format:             r.URL.Query().Get("format"),
		TimeOffsetSeconds:  playback.ParseTimeOffset(r.URL.Query().Get("timeOffset")),
		ReplayGainMode:     playback.ParseReplayGainMode(r.URL.Query().Get("replayGain")),
		ReplayGainPreampDb: playback.ParseReplayGainPreamp(r.URL.Query().Get("replayGainPreamp")),
	})
	switch {
	case err == nil:
		// Body committed by the service.
	case errors.Is(err, playback.ErrNotFound), errors.Is(err, playback.ErrUnauthorized):
		// Race with a deactivation between the probe and the service's own
		// load — same wire answer as the probe path.
		notFoundPlain(w)
	default:
		Error(w, r, CodeGeneric, "internal error")
	}
}

// probeSong loads the slice of the songs row the stream boundary needs.
// Active is returned separately: the old getSongById had no active filter, so
// existence and liveness stay distinguishable (inactive → 70, missing → 404).
func (h *Handler) probeSong(ctx context.Context, songID string) (filePath string, active bool, ok bool) {
	var activeFlag int
	err := h.db.QueryRowContext(ctx,
		`SELECT file_path, active FROM songs WHERE id = ?`, songID).
		Scan(&filePath, &activeFlag)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, false
	}
	if err != nil {
		return "", false, false
	}
	return filePath, activeFlag == 1, true
}

// coverArtHit serves one authorized, resolved cover art payload with the
// pinned cache header plus ETag/If-None-Match negotiation and optional
// fit-downscaled JPEG thumbnail when size is a valid positive integer.
// Scope checks run before this helper, so cache hits never bypass scope.
func (h *Handler) coverArtHit(w http.ResponseWriter, r *http.Request, contentType string, data []byte) {
	size, sizeOK := covercache.ParseSize(r.URL.Query().Get("size"))
	h.covers.Write(w, r, data, contentType, coverArtCacheControl, size, sizeOK)
}

// imageContentType is the pinned artist-image lookup: extension → MIME for
// the formats Sonarly writes (retired used the host mime table; container images
// may lack /etc/mime.types, so the table is pinned like playback's).
func imageContentType(filePath string) string {
	switch strings.ToLower(strings.TrimPrefix(filepath.Ext(filePath), ".")) {
	case "jpg", "jpeg":
		return "image/jpeg"
	case "png":
		return "image/png"
	case "webp":
		return "image/webp"
	case "gif":
		return "image/gif"
	}
	return "application/octet-stream"
}

// getCoverArt ports the old multi-tier resolution (retrieval.ts:156-253, R7):
// cached blob (scope-checked) → song → song's art → embedded picture →
// album → album's art → album's first song's embedded picture → playlist →
// a server-rendered 2x2 mosaic of the covers behind the playlist's visible
// songs (v2 delta, see mosaic.go/QUIRKS R7) → artist image file on disk →
// 302 redirect to the external artist_image_url → enveloped 70 "Cover art
// not found". Every hit carries the private day-long cache header.
func (h *Handler) getCoverArt(w http.ResponseWriter, r *http.Request) {
	id, _ := auth.IdentityFrom(r.Context())
	ctx := r.Context()
	artID := r.URL.Query().Get("id")
	scope, err := library.GetScope(ctx, h.db, id.UserID, id.IsAdmin)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	// Tier 1: cached blob.
	if format, data, found := h.coverArtBlob(ctx, artID); found {
		if ok, err := library.IsCoverArtInScope(ctx, h.db, scope, artID); err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		} else if !ok {
			Error(w, r, CodeForbidden, "Cover art not found")
			return
		}
		h.coverArtHit(w, r, format, data)
		return
	}

	// Tier 2: the id is a song → its art, then its embedded picture.
	var songFile string
	var songFound bool
	var songActiveCover sql.NullString
	err = h.db.QueryRowContext(ctx,
		`SELECT file_path, cover_art_id FROM songs WHERE id = ?`, artID).
		Scan(&songFile, &songActiveCover)
	switch {
	case errors.Is(err, sql.ErrNoRows):
	case err != nil:
		Error(w, r, CodeGeneric, "internal error")
		return
	default:
		songFound = true
	}
	if songFound {
		if ok, err := library.IsSongInScope(ctx, h.db, scope, artID); err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		} else if !ok {
			Error(w, r, CodeForbidden, "Cover art not found")
			return
		}
		if songActiveCover.Valid && songActiveCover.String != "" {
			if format, data, found := h.coverArtBlob(ctx, songActiveCover.String); found {
				h.coverArtHit(w, r, format, data)
				return
			}
		}
		if picture := embeddedPicture(songFile); picture != nil {
			h.coverArtHit(w, r, picture.MIMEType, picture.Data)
			return
		}
	}

	// Tier 3: the id is an album → its art, then its first song's picture.
	var albumFound bool
	err = h.db.QueryRowContext(ctx,
		`SELECT id FROM albums WHERE id = ?`, artID).
		Scan(&artID)
	switch {
	case errors.Is(err, sql.ErrNoRows):
	case err != nil:
		Error(w, r, CodeGeneric, "internal error")
		return
	default:
		albumFound = true
	}
	if albumFound {
		handled, err := h.serveAlbumArt(w, r, ctx, scope, artID)
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		if handled {
			return
		}
	}

	// Tier 4: the id is a playlist → a 2x2 mosaic of up to 4 distinct album
	// covers behind its visible songs. v2 delta over R7: v1 advertised
	// coverArt=playlist.id but never served it (clients answered 70), so
	// the playlist tier goes through the playlists service's CoverAlbums —
	// ONE access policy, viewer scope filter, hideExplicit, and the
	// share-token grant all mirror Get. Decodable cached covers render as
	// the mosaic (mirroring the web UI grid); albums without a usable blob
	// fall through to the per-album embedded-picture chain, then the next
	// candidate, then the artist tiers.
	if list, err := h.playlists.CoverAlbums(ctx, id, artID, r.URL.Query().Get("shareToken"), 4); err == nil {
		var tiles []image.Image
		var fallback []playlists.CoverAlbum
		for _, a := range list {
			if a.CoverArt != nil {
				if ok, err := library.IsCoverArtInScope(ctx, h.db, scope, *a.CoverArt); err != nil {
					Error(w, r, CodeGeneric, "internal error")
					return
				} else if ok {
					if format, data, found := h.coverArtBlob(ctx, *a.CoverArt); found {
						if img, err := decodeCover(format, data); err == nil {
							tiles = append(tiles, img)
							continue
						}
					}
				}
			}
			fallback = append(fallback, a)
		}
		if len(tiles) > 0 {
			jpegData, err := renderMosaic(tiles)
			if err != nil {
				Error(w, r, CodeGeneric, "internal error")
				return
			}
			h.coverArtHit(w, r, "image/jpeg", jpegData)
			return
		}
		for _, a := range fallback {
			// Playlist tier: out-of-scope albums are skipped like
			// out-of-scope cover blobs above (tier-1 parity applies to
			// direct art ids, not to playlist membership) — an
			// out-of-scope album must not 70 the whole playlist.
			ok, err := library.IsAlbumInScope(ctx, h.db, scope, a.ID)
			if err != nil {
				Error(w, r, CodeGeneric, "internal error")
				return
			}
			if !ok {
				continue
			}
			handled, err := h.serveAlbumArt(w, r, ctx, scope, a.ID)
			if err != nil {
				Error(w, r, CodeGeneric, "internal error")
				return
			}
			if handled {
				return
			}
		}
	}

	// Tier 4: artist image file on disk (active artists only, wire parity).
	var localPath sql.NullString
	err = h.db.QueryRowContext(ctx,
		`SELECT artist_image_local_path FROM artists WHERE id = ? AND active = 1`, artID).
		Scan(&localPath)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	if localPath.Valid && localPath.String != "" {
		if info, err := os.Stat(localPath.String); err == nil && !info.IsDir() {
			data, err := os.ReadFile(localPath.String)
			if err == nil {
				h.coverArtHit(w, r, imageContentType(localPath.String), data)
				return
			}
		}
	}

	// Tier 5: external artist image → redirect without the cache header
	// (the old redirect branch set none).
	var imageURL sql.NullString
	err = h.db.QueryRowContext(ctx,
		`SELECT artist_image_url FROM artists WHERE id = ? AND active = 1`, artID).
		Scan(&imageURL)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	if imageURL.Valid && imageURL.String != "" {
		w.Header().Set("Location", imageURL.String)
		w.WriteHeader(http.StatusFound)
		return
	}

	Error(w, r, CodeForbidden, "Cover art not found")
}

// serveAlbumArt is the R7 album branch shared by the album tier and the
// playlist tier: album cover blob (scope-checked) → the album's first
// active song's embedded picture. handled is true when a response was
// written — either a hit or the out-of-scope enveloped 70, which must not
// fall through to the artist tiers (B4 wire parity). A nonexistent album
// (or one with no resolvable art) returns handled=false so the caller can
// continue its own fall-through.
func (h *Handler) serveAlbumArt(w http.ResponseWriter, r *http.Request, ctx context.Context, scope library.Scope, albumID string) (handled bool, err error) {
	var albumCover sql.NullString
	err = h.db.QueryRowContext(ctx,
		`SELECT cover_art_id FROM albums WHERE id = ?`, albumID).Scan(&albumCover)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if ok, err := library.IsAlbumInScope(ctx, h.db, scope, albumID); err != nil {
		return false, err
	} else if !ok {
		Error(w, r, CodeForbidden, "Cover art not found")
		return true, nil
	}
	if albumCover.Valid && albumCover.String != "" {
		if format, data, found := h.coverArtBlob(ctx, albumCover.String); found {
			h.coverArtHit(w, r, format, data)
			return true, nil
		}
	}
	var firstSongFile string
	err = h.db.QueryRowContext(ctx,
		`SELECT s.file_path FROM songs s
		WHERE s.album_id = ? AND s.active = 1
		ORDER BY s.disc_number, s.track_number LIMIT 1`, albumID).
		Scan(&firstSongFile)
	if err == nil {
		if picture := embeddedPicture(firstSongFile); picture != nil {
			h.coverArtHit(w, r, picture.MIMEType, picture.Data)
			return true, nil
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return false, err
	}
	return false, nil
}

// coverArtBlob loads a cover_arts row (retired getCoverArtById).
func (h *Handler) coverArtBlob(ctx context.Context, id string) (format string, data []byte, found bool) {
	err := h.db.QueryRowContext(ctx,
		`SELECT format, data FROM cover_arts WHERE id = ?`, id).
		Scan(&format, &data)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil, false
	}
	if err != nil {
		return "", nil, false
	}
	return format, data, true
}

// embeddedPicture parses the first embedded picture of the file via the P4a
// metadata reader (the old music-metadata tier). Any failure → nil (fall
// through), exactly like the old try/catch.
func embeddedPicture(filePath string) *audio.Picture {
	md, err := audio.ReadMetadata(filePath)
	if err != nil || md.Picture == nil {
		return nil
	}
	return md.Picture
}

// getLyrics ports the old implementation, retired lines 255-285 (R8): lyrics by id (scope-checked) or
// artist+title (COLLATE NOCASE, scoped), always wrapped in the {value,
// artist?, title?} object — a bare string breaks py-opensonic.
func (h *Handler) getLyrics(w http.ResponseWriter, r *http.Request) {
	id, _ := auth.IdentityFrom(r.Context())
	ctx := r.Context()
	q := r.URL.Query()
	lyrics := ""
	scope, err := library.GetScope(ctx, h.db, id.UserID, id.IsAdmin)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	if songID := q.Get("id"); songID != "" {
		var text sql.NullString
		err := h.db.QueryRowContext(ctx,
			`SELECT lyrics FROM songs WHERE id = ?`, songID).Scan(&text)
		found := err == nil
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		if found {
			inScope, err := library.IsSongInScope(ctx, h.db, scope, songID)
			if err != nil {
				Error(w, r, CodeGeneric, "internal error")
				return
			}
			if inScope {
				lyrics = stringOr(nullString(text))
			}
		}
	} else if artist, title := q.Get("artist"), q.Get("title"); artist != "" && title != "" {
		songScope := library.ScopeCondition(scope, "s.library_id")
		var text sql.NullString
		err = h.db.QueryRowContext(ctx,
			`SELECT s.lyrics FROM songs s
			JOIN artists a ON a.id = s.artist_id
			WHERE a.name = ? COLLATE NOCASE AND s.title = ? COLLATE NOCASE AND s.active = 1 `+songScope.SQL+`
			LIMIT 1`,
			append([]any{artist, title}, songScope.Params...)...).Scan(&text)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		lyrics = stringOr(nullString(text))
	}

	respond(w, r, lyricsPayload{
		Envelope: okEnvelope(),
		Lyrics: lyricsBody{
			Value:  lyrics,
			Artist: q.Get("artist"),
			Title:  q.Get("title"),
		},
	})
}

// getAvatar serves the avatar of the user named by `username` (Subsonic
// getAvatar param). Avatars are already public via /api/avatars/{id}; the
// /rest route still sits behind the /rest auth hook. Missing/blank username,
// unknown user, or no avatar file answers plain-text 404 (binary convention
// R1/R10). Cache-Control matches the native avatar route (`public, max-age=86400`).
func (h *Handler) getAvatar(w http.ResponseWriter, r *http.Request) {
	username := strings.TrimSpace(r.URL.Query().Get("username"))
	if username == "" || h.users == nil {
		notFoundPlain(w)
		return
	}
	var userID string
	err := h.db.QueryRowContext(r.Context(),
		`SELECT id FROM users WHERE username = ?`, username).Scan(&userID)
	if errors.Is(err, sql.ErrNoRows) {
		notFoundPlain(w)
		return
	}
	if err != nil {
		http.Error(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}
	data, contentType, err := h.users.LoadAvatar(r.Context(), userID)
	if err != nil {
		if errors.Is(err, users.ErrNotFound) {
			notFoundPlain(w)
			return
		}
		http.Error(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.WriteHeader(http.StatusOK)
	w.Write(data)
}

// getInternetRadioStations / getPodcasts / getNewestPodcasts are the empty
// stubs the retired server served so sync clients succeed with zero items (R9).
func (h *Handler) getInternetRadioStations(w http.ResponseWriter, r *http.Request) {
	respond(w, r, internetRadioStationsPayload{
		Envelope: okEnvelope(),
		InternetRadioStations: internetRadioStationsBody{
			InternetRadioStation: []string{},
		},
	})
}

func (h *Handler) getPodcasts(w http.ResponseWriter, r *http.Request) {
	respond(w, r, podcastsPayload{
		Envelope: okEnvelope(),
		Podcasts: podcastsBody{Channel: []string{}},
	})
}

func (h *Handler) getNewestPodcasts(w http.ResponseWriter, r *http.Request) {
	respond(w, r, newestPodcastsPayload{
		Envelope:       okEnvelope(),
		NewestPodcasts: newestPodcastsBody{Episode: []string{}},
	})
}
