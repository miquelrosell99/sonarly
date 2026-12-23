import { describe, it, expect } from 'vitest';
import { replayGainLinear, normalizeReplayGainMode } from './replayGain.js';

// Exact mirror of replayGainVectors() in server/internal/modules/playback/replaygain_test.go.
const vectors: Array<{
  name: string;
  track: number | null;
  album: number | null;
  mode: string;
  preamp: number;
  want: number;
}> = [
  { name: 'off mode', track: -6, album: -3, mode: 'off', preamp: 0, want: 1 },
  { name: 'empty mode', track: -6, album: -3, mode: '', preamp: 0, want: 1 },
  { name: 'invalid mode', track: -6, album: -3, mode: 'loudness', preamp: 0, want: 1 },
  { name: 'off ignores preamp', track: -6, album: -3, mode: 'off', preamp: 10, want: 1 },
  { name: 'missing both track mode', track: null, album: null, mode: 'track', preamp: 0, want: 1 },
  { name: 'missing both album mode', track: null, album: null, mode: 'album', preamp: 0, want: 1 },
  { name: 'track mode', track: -6, album: -3, mode: 'track', preamp: 0, want: 0.5011872336272722 },
  { name: 'album mode', track: -6, album: -3, mode: 'album', preamp: 0, want: 0.7079457843841379 },
  { name: 'track fallback to album', track: null, album: -3, mode: 'track', preamp: 0, want: 0.7079457843841379 },
  { name: 'album fallback to track', track: -6, album: null, mode: 'album', preamp: 0, want: 0.5011872336272722 },
  { name: 'plus 6 dB', track: 6, album: null, mode: 'track', preamp: 0, want: 1.9952623149688795 },
  { name: 'minus 6 dB', track: -6, album: null, mode: 'track', preamp: 0, want: 0.5011872336272722 },
  { name: 'clamp high at +15 dB', track: 20, album: null, mode: 'track', preamp: 10, want: 5.623413251903491 },
  { name: 'clamp low at -30 dB', track: -40, album: null, mode: 'track', preamp: -10, want: 0.03162277660168379 },
  { name: 'preamp applied', track: -6, album: null, mode: 'track', preamp: 2, want: 0.6309573444801932 },
  { name: 'track tag 0 present still applies preamp', track: 0, album: null, mode: 'track', preamp: 3, want: 1.4125375446227544 },
  { name: 'preamp itself clamped to 15 dB', track: 0, album: null, mode: 'track', preamp: 25, want: 5.623413251903491 },
  { name: 'non-finite preamp ignored', track: -6, album: null, mode: 'track', preamp: NaN, want: 0.5011872336272722 },
];

describe('replayGainLinear (Go parity)', () => {
  for (const v of vectors) {
    it(v.name, () => {
      const got = replayGainLinear(v.track, v.album, v.mode, v.preamp);
      expect(Math.abs(got - v.want)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(v.want)));
    });
  }

  it('treats undefined gain fields (omitempty) as absent and preserves track 0 tag', () => {
    expect(replayGainLinear(undefined, undefined, 'track', 0)).toBe(1);
    expect(replayGainLinear(undefined, -6, 'track', 0)).toBeCloseTo(Math.pow(10, -6 / 20), 12);
  });
});

describe('normalizeReplayGainMode', () => {
  it('keeps track/album and maps off/garbage to off', () => {
    expect(normalizeReplayGainMode('track')).toBe('track');
    expect(normalizeReplayGainMode('album')).toBe('album');
    expect(normalizeReplayGainMode('off')).toBe('off');
    expect(normalizeReplayGainMode('LOUD')).toBe('off');
    expect(normalizeReplayGainMode(undefined)).toBe('off');
  });
});
