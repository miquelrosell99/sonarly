package playback

import (
	"math"
	"strconv"
	"strings"
)

// ReplayGain bounds: total dB (tag gain + preamp) is clamped to [-30, +15] dB
// before converting to a linear amplitude multiplier (peak tags are not stored).
// Request preamp values outside [-15, +15] dB fall back to 0.
const (
	ReplayGainMinTotalDb  = -30.0
	ReplayGainMaxTotalDb  = 15.0
	ReplayGainMinPreampDb = -15.0
	ReplayGainMaxPreampDb = 15.0

	maxTimeOffsetSeconds = 30 * 86400.0
)

// ReplayGainLinear computes the linear amplitude multiplier for the given
// mode ("track", "album", or anything else treated as off). nil pointers mean
// the tag is absent; in track mode missing track gain falls back to album gain
// and in album mode missing album gain falls back to track gain. Off/invalid
// mode returns exactly 1.0.
func ReplayGainLinear(trackGain, albumGain *float64, mode string, preampDb float64) float64 {
	if mode != "track" && mode != "album" {
		return 1.0
	}
	if math.IsNaN(preampDb) || math.IsInf(preampDb, 0) {
		preampDb = 0
	}
	if preampDb < ReplayGainMinPreampDb {
		preampDb = ReplayGainMinPreampDb
	}
	if preampDb > ReplayGainMaxPreampDb {
		preampDb = ReplayGainMaxPreampDb
	}
	var gainDb float64
	switch mode {
	case "track":
		if trackGain != nil {
			gainDb = *trackGain
		} else if albumGain != nil {
			gainDb = *albumGain
		}
	case "album":
		if albumGain != nil {
			gainDb = *albumGain
		} else if trackGain != nil {
			gainDb = *trackGain
		}
	}
	totalDb := gainDb + preampDb
	if math.IsNaN(totalDb) || math.IsInf(totalDb, 0) {
		return 1.0
	}
	if totalDb < ReplayGainMinTotalDb {
		totalDb = ReplayGainMinTotalDb
	}
	if totalDb > ReplayGainMaxTotalDb {
		totalDb = ReplayGainMaxTotalDb
	}
	factor := math.Pow(10, totalDb/20)
	if math.Abs(factor-1.0) < 1e-9 {
		return 1.0
	}
	return factor
}

// ParseReplayGainMode normalizes the `replayGain` stream query parameter:
// only exact "track" or "album" enable server-side transcode gain.
func ParseReplayGainMode(raw string) string {
	if raw == "track" || raw == "album" {
		return raw
	}
	return "off"
}

// ParseReplayGainPreamp parses `replayGainPreamp` (dB): a finite number in
// [-15, 15]; invalid or out-of-range values yield 0.
func ParseReplayGainPreamp(raw string) float64 {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0
	}
	v, err := strconv.ParseFloat(trimmed, 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < ReplayGainMinPreampDb || v > ReplayGainMaxPreampDb {
		return 0
	}
	return v
}

func normalizeTimeOffset(v float64) float64 {
	if v <= 0 || v > maxTimeOffsetSeconds || math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return v
}

// ParseTimeOffset parses `timeOffset` (seconds, integer or fractional) into
// [0, 30 days]; negative, non-finite, or invalid values yield 0.
func ParseTimeOffset(raw string) float64 {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0
	}
	v, err := strconv.ParseFloat(trimmed, 64)
	if err != nil {
		return 0
	}
	return normalizeTimeOffset(v)
}

// ParseTranscodeFormat normalizes the explicit `format` stream query value:
// lowercase mp3, aac, opus, or exact "raw"; unsupported values yield "" (unset).
func ParseTranscodeFormat(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "raw" {
		return "raw"
	}
	if _, ok := formatToCodec[trimmed]; ok {
		return trimmed
	}
	return ""
}
