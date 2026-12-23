package playback

import (
	"bytes"
	"encoding/binary"
	"log/slog"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
)

func fptr(v float64) *float64 { return &v }

// ReplayGain table vectors — mirrored 1:1 in web/src/features/player/replayGain.test.ts.
func replayGainVectors() []struct {
	name   string
	track  *float64
	album  *float64
	mode   string
	preamp float64
	want   float64
} {
	return []struct {
		name   string
		track  *float64
		album  *float64
		mode   string
		preamp float64
		want   float64
	}{
		{"off mode", fptr(-6), fptr(-3), "off", 0, 1},
		{"empty mode", fptr(-6), fptr(-3), "", 0, 1},
		{"invalid mode", fptr(-6), fptr(-3), "loudness", 0, 1},
		{"off ignores preamp", fptr(-6), fptr(-3), "off", 10, 1},
		{"missing both track mode", nil, nil, "track", 0, 1},
		{"missing both album mode", nil, nil, "album", 0, 1},
		{"track mode", fptr(-6), fptr(-3), "track", 0, 0.5011872336272722},
		{"album mode", fptr(-6), fptr(-3), "album", 0, 0.7079457843841379},
		{"track fallback to album", nil, fptr(-3), "track", 0, 0.7079457843841379},
		{"album fallback to track", fptr(-6), nil, "album", 0, 0.5011872336272722},
		{"plus 6 dB", fptr(6), nil, "track", 0, 1.9952623149688795},
		{"minus 6 dB", fptr(-6), nil, "track", 0, 0.5011872336272722},
		{"clamp high at +15 dB", fptr(20), nil, "track", 10, 5.623413251903491},
		{"clamp low at -30 dB", fptr(-40), nil, "track", -10, 0.03162277660168379},
		{"preamp applied", fptr(-6), nil, "track", 2, 0.6309573444801932},
		{"track tag 0 present still applies preamp", fptr(0), nil, "track", 3, 1.4125375446227544},
		{"preamp itself clamped to 15 dB", fptr(0), nil, "track", 25, 5.623413251903491},
		{"non-finite preamp ignored", fptr(-6), nil, "track", math.NaN(), 0.5011872336272722},
	}
}

func TestReplayGainLinearVectors(t *testing.T) {
	for _, tc := range replayGainVectors() {
		t.Run(tc.name, func(t *testing.T) {
			got := ReplayGainLinear(tc.track, tc.album, tc.mode, tc.preamp)
			if math.Abs(got-tc.want) > 1e-9*math.Max(1, math.Abs(tc.want)) {
				t.Fatalf("ReplayGainLinear(%v, %v, %q, %v) = %v, want %v", tc.track, tc.album, tc.mode, tc.preamp, got, tc.want)
			}
		})
	}
}

func TestReplayGainStreamParamParsers(t *testing.T) {
	for _, tc := range []struct {
		in   string
		want float64
	}{
		{"5", 5}, {"5.25", 5.25}, {"0", 0}, {"-1", 0}, {"abc", 0}, {"NaN", 0}, {"Inf", 0}, {"-Inf", 0},
		{"2592000", 2592000}, {"2592001", 0}, {"", 0},
	} {
		if got := ParseTimeOffset(tc.in); got != tc.want {
			t.Errorf("ParseTimeOffset(%q) = %v, want %v", tc.in, got, tc.want)
		}
	}
	for _, tc := range []struct {
		in   string
		want float64
	}{
		{"3.5", 3.5}, {"-15", -15}, {"15", 15}, {"15.5", 0}, {"-16", 0}, {"abc", 0}, {"NaN", 0}, {"Inf", 0}, {"", 0},
	} {
		if got := ParseReplayGainPreamp(tc.in); got != tc.want {
			t.Errorf("ParseReplayGainPreamp(%q) = %v, want %v", tc.in, got, tc.want)
		}
	}
	for in, want := range map[string]string{
		"mp3": "mp3", "aac": "aac", "opus": "opus", "raw": "raw",
		"wav": "", "flv": "", "MP3": "", "RAW": "", "": "",
	} {
		if got := ParseTranscodeFormat(in); got != want {
			t.Errorf("ParseTranscodeFormat(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDecideTranscodeWithOptionsMatrix(t *testing.T) {
	userCapPrefs := &UserTranscodePrefs{MaxBitrateKbps: 192, TranscodeFormat: "aac"}
	cases := []struct {
		name         string
		song         SongInfo
		user         *UserTranscodePrefs
		requested    int
		hasRequested bool
		opts         TranscodeOptions
		want         TranscodeDecision
	}{
		{
			name: "raw bypasses bitrate cap format timeOffset and volume gain",
			song: SongInfo{FilePath: "/a/song.flac", BitRate: 900000}, user: userCapPrefs, requested: 64, hasRequested: true,
			opts: TranscodeOptions{Format: "raw", TimeOffsetSeconds: 10, VolumeGain: 0.5},
			want: TranscodeDecision{},
		},
		{
			name: "raw bypasses user transcode format on mp3 with no cap",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{Format: "raw"},
			want: TranscodeDecision{},
		},
		{
			name: "explicit format=mp3 overrides user aac on flac",
			song: SongInfo{FilePath: "/a/song.flac"}, user: userCapPrefs,
			opts: TranscodeOptions{Format: "mp3"},
			want: TranscodeDecision{ShouldTranscode: true, Format: "mp3", MaxBitrateKbps: 192},
		},
		{
			name: "explicit format=opus on mp3 without bitrate cap transcodes to opus",
			song: SongInfo{FilePath: "/a/song.mp3"}, user: nil,
			opts: TranscodeOptions{Format: "opus"},
			want: TranscodeDecision{ShouldTranscode: true, Format: "opus"},
		},
		{
			name: "explicit format=mp3 on mp3 without cap or offset or gain direct serves",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{Format: "mp3"},
			want: TranscodeDecision{},
		},
		{
			name: "invalid format ignored and falls back to user prefs",
			song: SongInfo{FilePath: "/a/song.flac"}, user: userCapPrefs,
			opts: TranscodeOptions{Format: "wav"},
			want: TranscodeDecision{ShouldTranscode: true, Format: "aac", MaxBitrateKbps: 192},
		},
		{
			name: "invalid format on mp3 no cap stays direct",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{Format: "flv"},
			want: TranscodeDecision{},
		},
		{
			name: "timeOffset forces transcode on suffix-matching mp3 without bitrate cap",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{TimeOffsetSeconds: 12.5},
			want: TranscodeDecision{ShouldTranscode: true, Format: "mp3"},
		},
		{
			name: "timeOffset uses explicit format target when set",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{Format: "aac", TimeOffsetSeconds: 4},
			want: TranscodeDecision{ShouldTranscode: true, Format: "aac"},
		},
		{
			name: "non-unity volume gain forces transcode on direct-match mp3",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{VolumeGain: 0.5},
			want: TranscodeDecision{ShouldTranscode: true, Format: "mp3"},
		},
		{
			name: "unity volume gain and zero offset keep direct-match mp3 direct",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{VolumeGain: 1, TimeOffsetSeconds: 0},
			want: TranscodeDecision{},
		},
		{
			name: "zero and negative timeOffset do not force transcode",
			song: SongInfo{FilePath: "/a/song.mp3", BitRate: 128000}, user: nil,
			opts: TranscodeOptions{TimeOffsetSeconds: -3},
			want: TranscodeDecision{},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := DecideTranscodeWithOptions(tc.song, tc.user, tc.requested, tc.hasRequested, tc.opts)
			if got != tc.want {
				t.Fatalf("got %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestFfmpegArgsWithOptions(t *testing.T) {
	base := []string{"-hide_banner", "-loglevel", "error", "-i", "/music/a song.flac", "-map", "0:a:0", "-c:a", "libopus", "-b:a", "128k", "-f", "opus", "pipe:1"}
	if got := ffmpegArgs("/music/a song.flac", "opus", 0); !reflect.DeepEqual(got, base) {
		t.Fatalf("base args changed: %v", got)
	}

	got := ffmpegArgsWithOptions("/music/a song.flac", "mp3", 128, 12.34567, 0.5011872336)
	want := []string{
		"-hide_banner", "-loglevel", "error",
		"-ss", "12.346",
		"-i", "/music/a song.flac",
		"-map", "0:a:0",
		"-c:a", "libmp3lame",
		"-b:a", "128k",
		"-af", "volume=0.501187",
		"-f", "mp3", "pipe:1",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("extended args = %v, want %v", got, want)
	}
	if i := indexOfArg(got, "-ss"); i < 0 || i > indexOfArg(got, "-i") {
		t.Fatalf("-ss must precede -i: %v", got)
	}
	// Unity and NaN volume gains omit -af entirely.
	for _, g := range []float64{1, 0, math.NaN(), math.Inf(1)} {
		args := ffmpegArgsWithOptions("/a.flac", "mp3", 64, 0, g)
		if strings.Contains(strings.Join(args, " "), "-af") {
			t.Fatalf("unity/invalid gain %v must omit -af: %v", g, args)
		}
	}
}

func indexOfArg(args []string, needle string) int {
	for i, a := range args {
		if a == needle {
			return i
		}
	}
	return -1
}

func probeDurationSeconds(t *testing.T, path string) float64 {
	t.Helper()
	out, err := exec.Command("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path).CombinedOutput()
	if err != nil {
		t.Fatalf("ffprobe %s: %v (%s)", path, err, out)
	}
	d, err := strconv.ParseFloat(strings.TrimSpace(string(out)), 64)
	if err != nil {
		t.Fatalf("parse duration %q: %v", out, err)
	}
	return d
}

func meanAbsPCM(t *testing.T, audioFile string) float64 {
	t.Helper()
	pcm, err := exec.Command("ffmpeg", "-v", "error", "-i", audioFile, "-ss", "0.5", "-ac", "1", "-ar", "8000", "-f", "s16le", "-").Output()
	if err != nil {
		t.Fatalf("decode %s: %v", audioFile, err)
	}
	if len(pcm) < 16000 {
		t.Fatalf("decoded PCM too short: %d bytes", len(pcm))
	}
	var sum float64
	n := 0
	for i := 0; i+1 < len(pcm); i += 2 {
		s := int16(binary.LittleEndian.Uint16(pcm[i : i+2]))
		sum += math.Abs(float64(s))
		n++
	}
	return sum / float64(n)
}

// TestRealFFmpegTimeOffsetAndVolumeGain runs the real ffmpeg binary against a
// generated 16s sine tone and verifies (1) -ss reduces output duration by the
// requested offset and (2) the -af volume filter scales decoded sample
// amplitude by the linear ReplayGain factor.
func TestRealFFmpegTimeOffsetAndVolumeGain(t *testing.T) {
	requireFFmpeg(t)
	if _, err := exec.LookPath("ffprobe"); err != nil {
		t.Skip("ffprobe not on PATH")
	}
	dir := t.TempDir()
	src := filepath.Join(dir, "tone16.flac")
	if out, err := exec.Command("ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
		"sine=frequency=440:duration=16", "-c:a", "flac", src).CombinedOutput(); err != nil {
		t.Fatalf("generate tone fixture: %v (%s)", err, out)
	}

	streamToFile := func(name string, offset, gain float64) string {
		t.Helper()
		streamer := NewTranscodingStreamer(2, "", slog.Default())
		req := httptest.NewRequest(http.MethodGet, "/rest/stream.view?id=x", nil)
		rec := httptest.NewRecorder()
		outcome, err := streamer.Stream(rec, req, src, "mp3", 128, offset, gain)
		if err != nil || rec.Code != 200 || outcome.Bytes == 0 {
			t.Fatalf("transcode %s: err=%v status=%d bytes=%d", name, err, rec.Code, outcome.Bytes)
		}
		path := filepath.Join(dir, name+".mp3")
		if err := os.WriteFile(path, rec.Body.Bytes(), 0o644); err != nil {
			t.Fatal(err)
		}
		return path
	}

	fullPath := streamToFile("full", 0, 1)
	offsetPath := streamToFile("offset", 6, 1)
	gainPath := streamToFile("gain", 0, 0.25)

	fullDur := probeDurationSeconds(t, fullPath)
	offsetDur := probeDurationSeconds(t, offsetPath)
	if math.Abs(fullDur-16) > 0.8 {
		t.Fatalf("full duration = %.3f, want ~16s", fullDur)
	}
	if math.Abs((fullDur-offsetDur)-6) > 0.6 {
		t.Fatalf("offset duration = %.3f vs full %.3f, want ~6s shorter", offsetDur, fullDur)
	}

	unityAmp := meanAbsPCM(t, fullPath)
	gainAmp := meanAbsPCM(t, gainPath)
	ratio := gainAmp / unityAmp
	if math.Abs(ratio-0.25) > 0.03 {
		t.Fatalf("volume gain amplitude ratio = %.4f, want ~0.25 (unity %.1f, gained %.1f)", ratio, unityAmp, gainAmp)
	}
}

// TestStreamFormatOffsetReplayGainAndPreloadContract exercises HTTP param
// wiring, format=raw byte-exact bypass, server-side transcode gain header, and
// preload/direct/fail-closed guarantees on native and /rest stream endpoints.
func TestStreamFormatOffsetReplayGainAndPreloadContract(t *testing.T) {
	requireFFmpeg(t)
	env := newEnv(t, Options{})
	plain := env.cookie(t, "user-plain", "plain", false)
	alice := env.cookie(t, "user-alice", "alice", false)
	origMP3 := fileBytes(t, env.files["s-a1"])
	origFLAC := fileBytes(t, env.files["s-a2"])

	// 1. format=raw bypasses bitrate cap, timeOffset, and replayGain.
	res, body := env.do(t, "GET", "/api/stream/s-a1?format=raw&maxBitRate=64&timeOffset=1&replayGain=track&transcodeFallback=0", plain, nil)
	if res.StatusCode != 200 || !bytes.Equal(body, origMP3) || res.Header.Get("X-ReplayGain-Applied") != "" {
		t.Fatalf("format=raw must serve exact original bytes: status=%d len=%d header=%q",
			res.StatusCode, len(body), res.Header.Get("X-ReplayGain-Applied"))
	}

	// 2. Server-side replayGain on direct-match mp3 forces a transcode and sets header.
	env.mustExec(t, `UPDATE songs SET replay_gain = -6, replay_gain_album = -3 WHERE id = 's-a1'`)
	wantTrackFactor := strconv.FormatFloat(ReplayGainLinear(fptr(-6), fptr(-3), "track", 0), 'f', 6, 64)
	res, body = env.do(t, "GET", "/api/stream/s-a1?replayGain=track", plain, nil)
	if res.StatusCode != 200 || res.Header.Get("Content-Type") != "audio/mpeg" || bytes.Equal(body, origMP3) {
		t.Fatalf("non-unity replayGain must transcode direct-match mp3: status=%d CT=%q len=%d",
			res.StatusCode, res.Header.Get("Content-Type"), len(body))
	}
	if got := res.Header.Get("X-ReplayGain-Applied"); got != wantTrackFactor {
		t.Fatalf("X-ReplayGain-Applied = %q, want %q", got, wantTrackFactor)
	}

	// 3. replayGain=track on direct flac (with format=raw) serves direct original bytes and no header.
	res, body = env.do(t, "GET", "/api/stream/s-a2?format=raw&replayGain=track", plain, nil)
	if res.StatusCode != 200 || !bytes.Equal(body, origFLAC) || res.Header.Get("X-ReplayGain-Applied") != "" {
		t.Fatalf("direct stream must not apply server gain or emit header: status=%d len=%d", res.StatusCode, len(body))
	}

	// 4. format=opus&timeOffset=1 on flac returns Ogg Opus bytes.
	res, body = env.do(t, "GET", "/api/stream/s-a2?format=opus&timeOffset=1", plain, nil)
	if res.StatusCode != 200 || res.Header.Get("Content-Type") != "audio/opus" || !bytes.HasPrefix(body, []byte("OggS")) {
		t.Fatalf("format=opus&timeOffset=1: status=%d CT=%q head=%q", res.StatusCode, res.Header.Get("Content-Type"), body[:min(8, len(body))])
	}

	// 5. preload=1 wins over format/timeOffset/replayGain: direct bytes, no header.
	res, body = env.do(t, "GET", "/api/stream/s-a2?preload=1&format=opus&timeOffset=1&replayGain=track", alice, nil)
	if res.StatusCode != 200 || !bytes.Equal(body, origFLAC) || res.Header.Get("X-ReplayGain-Applied") != "" {
		t.Fatalf("preload must serve original bytes without gain filter: status=%d len=%d", res.StatusCode, len(body))
	}

	// 6. invalid format is ignored; negative/NaN timeOffset ignored → direct mp3.
	res, body = env.do(t, "GET", "/api/stream/s-a1?format=wav&timeOffset=-4&timeOffset=abc", plain, nil)
	if res.StatusCode != 200 || !bytes.Equal(body, origMP3) {
		t.Fatalf("invalid format/timeOffset must fall back to direct: status=%d len=%d", res.StatusCode, len(body))
	}
}

func TestStreamFailClosedWithNewTranscodeParams(t *testing.T) {
	env := newEnv(t, Options{FFmpegPath: "/no/such/ffmpeg-slice5a"})
	plain := env.cookie(t, "user-plain", "plain", false)
	origMP3 := fileBytes(t, env.files["s-a1"])
	env.mustExec(t, `UPDATE songs SET replay_gain = -6 WHERE id = 's-a1'`)

	for _, q := range []string{
		"format=opus&timeOffset=5&transcodeFallback=0",
		"timeOffset=5&transcodeFallback=0",
		"replayGain=track&transcodeFallback=0",
	} {
		res, body := env.do(t, "GET", "/api/stream/s-a1?"+q, plain, nil)
		if res.StatusCode != http.StatusServiceUnavailable || res.Header.Get("Retry-After") == "" {
			t.Fatalf("%s: fail-closed status=%d, want 503 + Retry-After", q, res.StatusCode)
		}
		if bytes.Contains(body, origMP3) || res.Header.Get("X-ReplayGain-Applied") != "" {
			t.Fatalf("%s: fail-closed leaked original bytes or gain header", q)
		}
		// Default fallback keeps original bytes and clears X-ReplayGain-Applied.
		fallbackQ := strings.Replace(q, "transcodeFallback=0", "transcodeFallback=1", 1)
		res2, body2 := env.do(t, "GET", "/api/stream/s-a1?"+fallbackQ, plain, nil)
		if res2.StatusCode != 200 || !bytes.Equal(body2, origMP3) || res2.Header.Get("X-ReplayGain-Applied") != "" {
			t.Fatalf("%s: fallback status=%d len=%d header=%q", fallbackQ, res2.StatusCode, len(body2), res2.Header.Get("X-ReplayGain-Applied"))
		}
	}
}
