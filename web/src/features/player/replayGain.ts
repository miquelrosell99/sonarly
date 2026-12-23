export type ReplayGainMode = 'off' | 'track' | 'album';

export const REPLAY_GAIN_MIN_TOTAL_DB = -30;
export const REPLAY_GAIN_MAX_TOTAL_DB = 15;
export const REPLAY_GAIN_MIN_PREAMP_DB = -15;
export const REPLAY_GAIN_MAX_PREAMP_DB = 15;

/**
 * Linear ReplayGain amplitude multiplier — mirror of Go
 * playback.ReplayGainLinear (identical table vectors in replayGain.test.ts).
 * null/undefined gain = tag absent; track mode falls back to album gain and
 * album mode falls back to track gain. Off/invalid mode returns exactly 1.
 */
export function replayGainLinear(
  trackGain: number | null | undefined,
  albumGain: number | null | undefined,
  mode: string,
  preampDb: number,
): number {
  if (mode !== 'track' && mode !== 'album') return 1;
  let preamp = Number.isFinite(preampDb) ? preampDb : 0;
  preamp = Math.min(REPLAY_GAIN_MAX_PREAMP_DB, Math.max(REPLAY_GAIN_MIN_PREAMP_DB, preamp));

  let gainDb = 0;
  if (mode === 'track') {
    gainDb = trackGain != null ? trackGain : albumGain != null ? albumGain : 0;
  } else {
    gainDb = albumGain != null ? albumGain : trackGain != null ? trackGain : 0;
  }
  let totalDb = gainDb + preamp;
  if (!Number.isFinite(totalDb)) return 1;
  totalDb = Math.min(REPLAY_GAIN_MAX_TOTAL_DB, Math.max(REPLAY_GAIN_MIN_TOTAL_DB, totalDb));
  const factor = Math.pow(10, totalDb / 20);
  return Math.abs(factor - 1) < 1e-9 ? 1 : factor;
}

/** Normalizes untrusted preference values to a known ReplayGain mode. */
export function normalizeReplayGainMode(value: unknown): ReplayGainMode {
  return value === 'track' || value === 'album' ? value : 'off';
}
