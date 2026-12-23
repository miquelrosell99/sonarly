package playback

import (
	"context"
	"testing"
)

// Regression: the self-service playback columns on users (written by
// PATCH /api/me/playback via UpdateTranscoding) feed transcodePrefs, and
// user.max_bitrate_kbps stays a hard ceiling: min(requested, userCap).
func TestSelfServiceColumnsFeedTranscodePrefsHardCeiling(t *testing.T) {
	env := newEnv(t, Options{})
	ctx := context.Background()

	env.mustExec(t, `UPDATE users SET max_bitrate_kbps = 128, transcode_format = 'opus' WHERE id = 'user-alice'`)
	prefs := env.svc.transcodePrefs(ctx, "user-alice")
	if prefs.MaxBitrateKbps != 128 || prefs.TranscodeFormat != "opus" {
		t.Fatalf("transcodePrefs = %+v, want cap=128 format=opus", prefs)
	}

	flac := SongInfo{FilePath: "/music/track.flac", BitRate: 1100000}
	// Caller asks for 192 kbps but the user cap is 128 → 128.
	got := DecideTranscode(flac, prefs, 192, true)
	if !got.ShouldTranscode || got.Format != "opus" || got.MaxBitrateKbps != 128 {
		t.Fatalf("DecideTranscode cap clamp = %+v, want opus @128", got)
	}
	// Caller asks below the cap → request honored (cap is a ceiling, not a floor).
	gotLow := DecideTranscode(flac, prefs, 64, true)
	if !gotLow.ShouldTranscode || gotLow.MaxBitrateKbps != 64 {
		t.Fatalf("DecideTranscode below cap = %+v, want 64", gotLow)
	}
}
