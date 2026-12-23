import { describe, it, expect, beforeEach } from 'vitest';
import { streamUrl, tabClientId } from './streamUrl.js';

function paramsOf(url: string): URLSearchParams {
  return new URL(url, 'http://localhost').searchParams;
}

describe('streamUrl', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
    window.sessionStorage.clear();
  });

  it('builds the session stream URL with per-tab client id and fail-closed transcode param', () => {
    const url = streamUrl('song-1');
    expect(url.startsWith('/rest/stream.view?id=song-1&')).toBe(true);
    const params = paramsOf(url);
    expect(params.get('c')).toBeTruthy();
    expect(params.get('c')).toBe(tabClientId());
    expect(params.get('transcodeFallback')).toBe('0');
    expect(params.has('preload')).toBe(false);
  });

  it('keeps the client id stable across calls in the same tab session', () => {
    const a = paramsOf(streamUrl('song-1')).get('c');
    const b = paramsOf(streamUrl('song-2')).get('c');
    expect(a).toBe(b);
    expect(window.sessionStorage.getItem('sonarly:tab-client-id')).toBe(a);
  });

  it('adds preload=1 without overloading c on preload URLs', () => {
    const main = streamUrl('song-2');
    const preload = streamUrl('song-2', { preload: true });
    const mainParams = paramsOf(main);
    const preloadParams = paramsOf(preload);
    expect(preloadParams.get('preload')).toBe('1');
    expect(preloadParams.get('c')).toBe(mainParams.get('c'));
    expect(preloadParams.get('transcodeFallback')).toBe('0');
    expect(preload).not.toBe(main);
  });

  it('uses the server share param (not shareToken) for guest streams', () => {
    window.history.pushState({}, '', '/playlists/p1?shareToken=tok-123');
    const url = streamUrl('song-1');
    expect(url).toContain('/api/stream/song-1?share=tok-123&');
    expect(url).not.toContain('shareToken=');
    expect(paramsOf(url).get('c')).toBeTruthy();
  });

  it('omits replayGain params when off/default and includes them only for track/album', () => {
    expect(paramsOf(streamUrl('s1')).has('replayGain')).toBe(false);
    expect(paramsOf(streamUrl('s1', { replayGainMode: 'off', replayGainPreampDb: 3 })).has('replayGain')).toBe(false);
    const track = paramsOf(streamUrl('s1', { replayGainMode: 'track', replayGainPreampDb: -2.5 }));
    expect(track.get('replayGain')).toBe('track');
    expect(track.get('replayGainPreamp')).toBe('-2.5');
    const album = paramsOf(streamUrl('s1', { replayGainMode: 'album' }));
    expect(album.get('replayGain')).toBe('album');
    expect(album.has('replayGainPreamp')).toBe(false);
  });

  it('round-trips URL-encoded tokens', () => {
    const token = 'tok/+=abc';
    window.history.pushState({}, '', `/?shareToken=${encodeURIComponent(token)}`);
    expect(paramsOf(streamUrl('s')).get('share')).toBe(token);
  });
});
