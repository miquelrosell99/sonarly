package playback

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/miquelrosell99/sonarly/server/internal/db"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playlists"
)

// ErrNotFound is the single not-found sentinel for the playback domain: a
// missing song, an inactive song (S2 sign-off S5 — the retired server silently streamed
// those), an out-of-scope song, and a vanished file are indistinguishable,
// so ids cannot be probed (same contract as the catalog module).
var ErrNotFound = errors.New("playback: not found")

// ErrUnauthorized is the anonymous-stream answer: no share token presented,
// or a token no link-shared playlist answers to (old answered 403; the Go server uses
// 401, the same status an anonymous request without credentials gets).
var ErrUnauthorized = errors.New("playback: unauthorized")

// Options configures the streaming service.
type Options struct {
	// MaxConcurrentTranscodes caps simultaneous ffmpeg processes (default 2).
	// Direct streams are never capped.
	MaxConcurrentTranscodes int
	// FFmpegPath is the ffmpeg binary to exec; "" or "ffmpeg" resolves via
	// PATH. A custom path exists for container images that pin the binary.
	FFmpegPath string
}

// StreamEvent describes one authorized stream for the recorder hook: the
// playback module defines the type and the Recorder interface, downstream
// modules (players) implement it, and main.go registers the implementation
// — no import cycle.
type StreamEvent struct {
	SongID   string
	Title    string
	ArtistID *string
	AlbumID  *string
	Duration *int
}

// Recorder observes every stream the service serves (the Go server's deviation from
// the retired server, whose tracker only saw OpenSubsonic clients — the Go server records ALL
// streams). Implementations must be cheap and non-blocking: the hook runs
// on the streaming path.
type Recorder interface {
	RecordStream(r *http.Request, userID string, ev StreamEvent)
}

// Service is the playback domain API: streaming (direct + transcode),
// scrobbling, and bookmarks. Layering follows the Go server convention
// (routes → service → repository): routes parse and validate HTTP, the
// service enforces liveness + library scope and orchestrates, the
// streamers own the wire behavior.
type Service struct {
	db        *sql.DB
	direct    DirectStreamer
	transcode *TranscodingStreamer
	policy    *playlists.Policy
	log       *slog.Logger
	recorder  Recorder
}

func NewService(db *sql.DB, opts Options, log *slog.Logger, policy *playlists.Policy) *Service {
	if log == nil {
		log = slog.Default()
	}
	if policy == nil {
		policy = playlists.NewPolicy()
	}
	return &Service{
		db:        db,
		transcode: NewTranscodingStreamer(opts.MaxConcurrentTranscodes, opts.FFmpegPath, log),
		policy:    policy,
		log:       log,
	}
}

// TranscodingStreamer exposes the streamer so tests can observe spawned PIDs
// and so the route layer can answer HEAD without spawning. Production route
// code must not call Stream directly — go through Service.Stream.
func (s *Service) TranscodingStreamer() *TranscodingStreamer { return s.transcode }

// SetRecorder registers the stream observer (the players tracker in
// main.go). Called at wiring time, before the server starts; a nil
// recorder means "observe nothing".
func (s *Service) SetRecorder(rec Recorder) { s.recorder = rec }

// playSong is the slice of the songs row playback needs.
type playSong struct {
	id              string
	filePath        string
	bitRate         int // bits per second as stored; 0 = NULL (unknown)
	title           string
	artistID        *string
	albumID         *string
	duration        *int
	replayGain      *float64
	replayGainAlbum *float64
}

// loadPlayableSong resolves a song for playback: the row must exist with
// active = 1 AND sit inside the caller's library scope, otherwise
// ErrNotFound. Anonymous callers (no session identity) are authorized ONLY
// by a playlist share token: the token must belong to a link-shared
// playlist (ErrUnauthorized otherwise — the token itself is bogus) and must
// grant the song through the playlist policy (ErrNotFound otherwise — a
// valid token never authorizes another playlist's content). A valid token
// skips the library-scope check by design: the old share semantics — the token
// authorizes the linked playlist's own content, scope applies to signed-in
// users only. A signed-in caller always wins: the share token is consulted
// only for anonymous requests. When download is true the anonymous path
// additionally requires the link's share_download flag (ErrNotFound) —
// binaries are never granted by stream rights alone.
func (s *Service) loadPlayableSong(ctx context.Context, id auth.Identity, songID, shareToken string, download bool) (*playSong, error) {
	if id.UserID == "" {
		if shareToken == "" {
			return nil, ErrUnauthorized
		}
		exists, err := s.policy.TokenExists(ctx, s.db, shareToken)
		if err != nil {
			return nil, err
		}
		if !exists {
			return nil, ErrUnauthorized
		}
		granted, err := s.policy.TokenGrantsSong(ctx, s.db, shareToken, songID)
		if err != nil {
			return nil, err
		}
		if !granted {
			return nil, ErrNotFound
		}
		if download {
			if err := s.streamDownloadGate(ctx, shareToken); err != nil {
				return nil, err
			}
		}
		return s.loadActiveSong(ctx, songID)
	}

	scope, err := library.GetScope(ctx, s.db, id.UserID, id.IsAdmin)
	if err != nil {
		return nil, err
	}
	ok, err := library.IsSongInScope(ctx, s.db, scope, songID)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrNotFound
	}
	return s.loadActiveSong(ctx, songID)
}

// loadActiveSong loads an active song row without any scope check; callers
// have already authorized the id.
func (s *Service) loadActiveSong(ctx context.Context, songID string) (*playSong, error) {
	var song playSong
	// bit_rate/duration are fractional REALs on written by the retired server legacy rows
	// (observed in production: bit_rate 924936.36, duration 254.77); the
	// tolerant db.NullInt64 truncates instead of erroring — the strict
	// sql.NullInt64 500'd /api/stream for those rows.
	var bitRate, duration db.NullInt64
	err := s.db.QueryRowContext(ctx,
		`SELECT id, file_path, bit_rate, title, artist_id, album_id, duration, replay_gain, replay_gain_album
		FROM songs WHERE id = ? AND active = 1`, songID).
		Scan(&song.id, &song.filePath, &bitRate, &song.title, &song.artistID, &song.albumID, &duration, &song.replayGain, &song.replayGainAlbum)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if v, ok := bitRate.Value(); ok {
		song.bitRate = int(v)
	}
	if v, ok := duration.Value(); ok {
		d := int(v)
		song.duration = &d
	}
	return &song, nil
}

// transcodePrefs loads the caller's transcode preferences. A format the
// codec table doesn't know is dropped (old would hand ffmpeg an empty codec;
// the Go server treats it as unset instead).
func (s *Service) transcodePrefs(ctx context.Context, userID string) *UserTranscodePrefs {
	var prefs UserTranscodePrefs
	var maxBR sql.NullInt64
	var format sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT max_bitrate_kbps, transcode_format FROM users WHERE id = ?`, userID).
		Scan(&maxBR, &format)
	if err != nil {
		return &prefs
	}
	if maxBR.Valid {
		prefs.MaxBitrateKbps = int(maxBR.Int64)
	}
	if format.Valid {
		if _, known := formatToCodec[format.String]; known {
			prefs.TranscodeFormat = format.String
		}
	}
	return &prefs
}

// Stream answers w with the song's audio. requested/hasRequested carry the
// parsed maxBitRate query preference; download forces the direct,
// Content-Disposition-tagged variant (old download.view never transcodes).
// shareToken carries the P6 share-token hook: consulted ONLY when the
// request is anonymous (a session identity wins), authorizing the song when
// it belongs to the token's link-shared playlist — see loadPlayableSong.
// preload (preload=1/preload=true) marks a speculative cache-warming fetch:
// it never calls the recorder hook and never transcodes (serves direct bytes
// with normal Range support) so preloading cannot pollute now-playing or
// occupy an ffmpeg slot. failClosed (transcodeFallback=0) answers a 503 +
// Retry-After with zero original-file bytes when ffmpeg fails at spawn/pipe
// startup instead of falling back to direct bytes; default fallback is R5.
// Errors before the first byte (missing/inactive/out-of-scope song,
// anonymous without a valid token) are returned for the route layer to map
// onto the error contract; once bytes are flowing the response is committed
// and failures are logged instead.
//
// Decision order: liveness + scope (or token grant) → decide (skipped for
// download/preload) → HEAD shortcut → transcode (fail-closed 503 or direct
// fallback on startup failure), or direct. Transcode saturation answers 503
// + Retry-After and direct streams are never capped.
// StreamOptions carries the per-request parameters for Stream.
type StreamOptions struct {
	Requested          int
	HasRequested       bool
	Download           bool
	ShareToken         string
	Preload            bool
	FailClosed         bool
	Format             string  // explicit format override ("mp3"|"aac"|"opus") or "raw"
	TimeOffsetSeconds  float64 // seconds into source (0 = start); forces transcode unless raw/preload/download
	ReplayGainMode     string  // "track" | "album" | anything else (off) — server-side transcode gain
	ReplayGainPreampDb float64 // dB in [-15,15]; invalid values treated as 0
}

func (s *Service) Stream(w http.ResponseWriter, r *http.Request, id auth.Identity, songID string, opts StreamOptions) error {
	song, err := s.loadPlayableSong(r.Context(), id, songID, opts.ShareToken, opts.Download)
	if err != nil {
		return err
	}

	preload := opts.Preload
	// The recorder hook sees every authorized non-preload GET stream (Go-server
	// counts ALL clients, not just Subsonic ones). RecordStream only updates the
	// now-playing tracker; play counts and listening_history rows are written
	// exclusively by Scrobble. HEAD probes and preloads never reach here.
	if !preload && s.recorder != nil && r.Method != http.MethodHead {
		s.recorder.RecordStream(r, id.UserID, StreamEvent{
			SongID:   song.id,
			Title:    song.title,
			ArtistID: song.artistID,
			AlbumID:  song.albumID,
			Duration: song.duration,
		})
	}

	volumeGain := 1.0
	rgActive := false
	if mode := ParseReplayGainMode(opts.ReplayGainMode); mode != "off" {
		preamp := opts.ReplayGainPreampDb
		if preamp < ReplayGainMinPreampDb || preamp > ReplayGainMaxPreampDb {
			preamp = 0
		}
		volumeGain = ReplayGainLinear(song.replayGain, song.replayGainAlbum, mode, preamp)
		rgActive = true
	}

	decision := TranscodeDecision{}
	if !opts.Download && !preload {
		decision = DecideTranscodeWithOptions(SongInfo{FilePath: song.filePath, BitRate: song.bitRate},
			s.transcodePrefs(r.Context(), id.UserID), opts.Requested, opts.HasRequested, TranscodeOptions{
				Format:            opts.Format,
				TimeOffsetSeconds: opts.TimeOffsetSeconds,
				VolumeGain:        volumeGain,
			})
	}

	if decision.ShouldTranscode {
		timeOffset := normalizeTimeOffset(opts.TimeOffsetSeconds)
		setApplied := func() {
			if rgActive {
				w.Header().Set("X-ReplayGain-Applied", strconv.FormatFloat(volumeGain, 'f', 6, 64))
			}
		}
		clearApplied := func() { w.Header().Del("X-ReplayGain-Applied") }
		setApplied()
		if r.Method == http.MethodHead {
			// wire parity: headers only, no ffmpeg spawned.
			HeadHeaders(w, decision.Format)
			return nil
		}
		_, err := s.transcode.Stream(w, r, song.filePath, decision.Format, decision.MaxBitrateKbps, timeOffset, volumeGain)
		if err == nil {
			return nil
		}
		switch {
		case ErrSlotsFull(err):
			clearApplied()
			w.Header().Set("Retry-After", RetryAfter())
			http.Error(w, "Transcode slots full", http.StatusServiceUnavailable)
		case errors.Is(err, context.Canceled):
			// Client disconnected before/at spawn; nothing more to do.
		default:
			// Spawn/pipe failure BEFORE any body byte (Go surfaces spawn
			// errors synchronously — no the old B12 race). Fail-closed clients
			// get 503 + Retry-After with zero original bytes; default clients
			// keep R5 direct fallback.
			clearApplied()
			if opts.FailClosed {
				s.log.ErrorContext(r.Context(), "transcode spawn failed, answering 503 (fail-closed)",
					"req", middleware.GetReqID(r.Context()), "file", song.filePath, "err", err.Error())
				w.Header().Set("Retry-After", RetryAfter())
				http.Error(w, "Transcode unavailable", http.StatusServiceUnavailable)
			} else {
				s.log.ErrorContext(r.Context(), "transcode spawn failed, falling back to direct",
					"req", middleware.GetReqID(r.Context()), "file", song.filePath, "err", err.Error())
				s.direct.Stream(w, r, song.filePath, false)
			}
		}
		return nil
	}

	s.direct.Stream(w, r, song.filePath, opts.Download)
	return nil
}

// ReportNowPlaying refreshes the caller's now-playing tracker entry after a
// client-side gapless handoff from a preload=1 standby deck (whose stream GET
// deliberately skipped recording). Scope and liveness rules match Stream;
// only the recorder hook runs, never Scrobble, so play_count and
// listening_history are untouched. `?c=` on r selects the tracker device key.
func (s *Service) ReportNowPlaying(r *http.Request, id auth.Identity, songID string) error {
	song, err := s.loadPlayableSong(r.Context(), id, songID, "", false)
	if err != nil {
		return err
	}
	if s.recorder != nil {
		s.recorder.RecordStream(r, id.UserID, StreamEvent{
			SongID:   song.id,
			Title:    song.title,
			ArtistID: song.artistID,
			AlbumID:  song.albumID,
			Duration: song.duration,
		})
	}
	return nil
}

// PreloadParam reports whether the `preload` query value requests speculative
// preload behavior: exact values "1" or "true" (anything else is normal playback).
func PreloadParam(raw string) bool { return raw == "1" || raw == "true" }

// TranscodeFailClosed reports whether the `transcodeFallback` query value opts
// out of R5 direct fallback: only exact "0" disables fallback; absent, "1", or
// any other value keeps the legacy fallback default.
func TranscodeFailClosed(raw string) bool { return raw == "0" }
