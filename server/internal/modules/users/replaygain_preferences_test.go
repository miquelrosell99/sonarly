package users_test

import (
	"net/http"
	"testing"
)

func TestReplayGainPreferencesAllowlistAndValidation(t *testing.T) {
	s := newTestServer(t)
	admin := s.setup(t, "admin", adminPass)

	defaults := s.getPreferences(t, admin)
	if defaults["replayGainMode"] != "off" || defaults["replayGainPreampDb"] != float64(0) {
		t.Fatalf("ReplayGain defaults missing from GET: %v", defaults)
	}

	rec := s.do(t, http.MethodPatch, "/api/me/preferences", map[string]any{
		"replayGainMode": "album", "replayGainPreampDb": -4.5,
	}, admin)
	if rec.Code != http.StatusOK {
		t.Fatalf("valid ReplayGain patch rejected: %d %s", rec.Code, rec.Body.String())
	}
	after := s.getPreferences(t, admin)
	if after["replayGainMode"] != "album" || after["replayGainPreampDb"] != -4.5 {
		t.Fatalf("ReplayGain preferences not persisted: %v", after)
	}

	for _, bad := range []map[string]any{
		{"replayGainMode": "loudness"},
		{"replayGainMode": true},
		{"replayGainPreampDb": 15.1},
		{"replayGainPreampDb": -15.1},
		{"replayGainPreampDb": "3"},
		{"replayGainPreampDb": nil},
		{"replayGainPreamp": 2},
	} {
		rec := s.do(t, http.MethodPatch, "/api/me/preferences", bad, admin)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("invalid ReplayGain patch %v: status = %d, want 400 (%s)", bad, rec.Code, rec.Body.String())
		}
	}

	// Boundary values accepted.
	for _, preamp := range []float64{-15, 15} {
		rec := s.do(t, http.MethodPatch, "/api/me/preferences", map[string]any{"replayGainPreampDb": preamp}, admin)
		if rec.Code != http.StatusOK {
			t.Fatalf("boundary preamp %v rejected: %d", preamp, rec.Code)
		}
	}
}
