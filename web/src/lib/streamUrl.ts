import { getShareToken } from './shareToken.js';

const TAB_CLIENT_KEY = 'sonarly:tab-client-id';
let fallbackClientId: string | null = null;

function randomClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

// Stable per browser tab (sessionStorage survives reloads in that tab but is
// distinct across tabs). Tracker keys now-playing by `c` so two tabs get
// separate now-playing entries; scrobble/history client labels are unchanged.
export function tabClientId(): string {
  try {
    const existing = window.sessionStorage.getItem(TAB_CLIENT_KEY);
    if (existing) return existing;
    const created = randomClientId();
    window.sessionStorage.setItem(TAB_CLIENT_KEY, created);
    return created;
  } catch {
    if (!fallbackClientId) fallbackClientId = randomClientId();
    return fallbackClientId;
  }
}

export interface StreamUrlOptions {
  preload?: boolean;
  replayGainMode?: 'off' | 'track' | 'album';
  replayGainPreampDb?: number;
}

// Player stream URL (Web Audio engine byte fetches and progressive <audio>
// fallback). Every player URL carries the per-tab `c` client identity and
// `transcodeFallback=0` so web playback never silently receives original file
// bytes after a transcode startup failure. Engine byte fetches (fetch +
// decodeAudioData, current and prefetched next track) add `preload=1`: the
// server skips RecordStream now-playing and streams direct bytes without
// spawning ffmpeg. Progressive <audio> fallback loads omit `preload` so normal
// server streaming/transcode and RecordStream apply. Share-link viewers use
// /api/stream with `share` (not `shareToken`).
export function streamUrl(songId: string, options?: StreamUrlOptions): string {
  const shareToken = getShareToken();
  const base = shareToken
    ? `/api/stream/${songId}?share=${encodeURIComponent(shareToken)}`
    : `/rest/stream.view?id=${songId}`;
  const params = new URLSearchParams();
  params.set('c', tabClientId());
  params.set('transcodeFallback', '0');
  if (options?.preload) params.set('preload', '1');
  // Server-side ffmpeg ReplayGain is opt-in via URL for external callers; the
  // web player leaves these omitted and applies GainNode in Web Audio instead.
  if (options?.replayGainMode === 'track' || options?.replayGainMode === 'album') {
    params.set('replayGain', options.replayGainMode);
    if (typeof options.replayGainPreampDb === 'number' && Number.isFinite(options.replayGainPreampDb)) {
      params.set('replayGainPreamp', String(options.replayGainPreampDb));
    }
  }
  return `${base}&${params.toString()}`;
}
