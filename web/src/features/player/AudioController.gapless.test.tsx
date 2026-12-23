import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { AudioController, type AudioControllerProps } from './AudioController.js';
import { usePlayer, resetPlayer, type PlayerSong } from '../../stores/playerStore.js';
import { api } from '../../lib/api.js';

const mockNotify = vi.hoisted(() => vi.fn());

vi.mock('../../lib/api.js', () => ({ api: vi.fn() }));
vi.mock('../../contexts/NotificationContext.js', () => ({
  useNotification: () => ({ notify: mockNotify }),
}));
vi.mock('../../hooks/useAutoDj.js', () => ({ useAutoDj: vi.fn() }));

const apiMock = vi.mocked(api);

const playLog: HTMLMediaElement[] = [];
const loadLog: HTMLMediaElement[] = [];
let srcWrites = new WeakMap<HTMLMediaElement, number>();
const currentTimes = new WeakMap<HTMLMediaElement, number>();
const durations = new WeakMap<HTMLMediaElement, number>();
const pausedStates = new WeakMap<HTMLMediaElement, boolean>();

const mediaSessionStub = {
  metadata: null as unknown,
  playbackState: 'none' as string,
  setActionHandler: vi.fn(),
  setPositionState: vi.fn(),
};
const mediaMetadataInits: Array<{ title?: string }> = [];

class MediaMetadataMock {
  title?: string;
  constructor(init: { title?: string }) {
    this.title = init.title;
    mediaMetadataInits.push(init);
  }
}

function getActionHandler(action: string) {
  const call = mediaSessionStub.setActionHandler.mock.calls.find(([a]) => a === action);
  return call?.[1] as ((details?: { seekTime?: number }) => void) | undefined;
}

function song(id: string, duration = 100): PlayerSong {
  return { id, title: `Song ${id}`, duration, artistName: `Artist ${id}` } as PlayerSong;
}

const srcWritesFor = (el: HTMLMediaElement) => srcWrites.get(el) ?? 0;
const loadsFor = (el: HTMLMediaElement) => loadLog.filter((item) => item === el).length;

function renderDecks(props?: AudioControllerProps) {
  const view = render(<AudioController {...props} />);
  const [deckA, deckB] = Array.from(view.container.querySelectorAll('audio')) as HTMLAudioElement[];
  if (!deckA || !deckB) throw new Error('expected two <audio> decks');
  return { ...view, deckA, deckB };
}

function scrobblePaths(songId?: string): string[] {
  return apiMock.mock.calls
    .map(([path]) => String(path))
    .filter((path) => songId ? path === `/songs/${songId}/scrobble` : path.endsWith('/scrobble'));
}

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    playLog.push(this);
    pausedStates.set(this, false);
    return Promise.resolve();
  };
  window.HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
    pausedStates.set(this, true);
  };
  window.HTMLMediaElement.prototype.load = function (this: HTMLMediaElement) {
    loadLog.push(this);
  };

  const srcDescriptor = Object.getOwnPropertyDescriptor(window.HTMLMediaElement.prototype, 'src')!;
  Object.defineProperty(window.HTMLMediaElement.prototype, 'src', {
    configurable: true,
    get() { return srcDescriptor.get!.call(this); },
    set(value: string) {
      srcWrites.set(this, (srcWrites.get(this) ?? 0) + 1);
      srcDescriptor.set!.call(this, value);
    },
  });
  Object.defineProperty(window.HTMLMediaElement.prototype, 'currentTime', {
    configurable: true,
    get(this: HTMLMediaElement) { return currentTimes.get(this) ?? 0; },
    set(this: HTMLMediaElement, value: number) { currentTimes.set(this, value); },
  });
  Object.defineProperty(window.HTMLMediaElement.prototype, 'duration', {
    configurable: true,
    get(this: HTMLMediaElement) { return durations.get(this) ?? Number.NaN; },
    set(this: HTMLMediaElement, value: number) { durations.set(this, value); },
  });
  Object.defineProperty(window.HTMLMediaElement.prototype, 'paused', {
    configurable: true,
    get(this: HTMLMediaElement) { return pausedStates.get(this) ?? true; },
  });

  Object.defineProperty(navigator, 'mediaSession', { value: mediaSessionStub, configurable: true });
  vi.stubGlobal('MediaMetadata', MediaMetadataMock);
});

beforeEach(() => {
  vi.useFakeTimers();
  resetPlayer();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  mockNotify.mockClear();
  apiMock.mockReset();
  apiMock.mockResolvedValue({ ok: true } as never);
  playLog.length = 0;
  loadLog.length = 0;
  srcWrites = new WeakMap();
  mediaSessionStub.metadata = null;
  mediaSessionStub.playbackState = 'none';
  mediaSessionStub.setActionHandler.mockClear();
  mediaSessionStub.setPositionState.mockClear();
  mediaMetadataInits.length = 0;
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
});

describe('dual-deck gapless handoff', () => {
  it('hands off to the pre-buffered standby without touching src or load() on either element and advances state once', () => {
    const { deckA, deckB } = renderDecks({ userId: 'user-1' });
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
    });
    act(() => {
      usePlayer.setState({ currentTime: 80 });
    });
    expect(deckA.currentTime).toBe(80);
    expect(deckB.getAttribute('src')).toContain('preload=1');

    const outSrcBefore = deckA.getAttribute('src');
    const inSrcBefore = deckB.getAttribute('src');
    const outWritesBefore = srcWritesFor(deckA);
    const inWritesBefore = srcWritesFor(deckB);
    const outLoadsBefore = loadsFor(deckA);
    const inLoadsBefore = loadsFor(deckB);
    const playLogStart = playLog.length;

    act(() => {
      fireEvent.ended(deckA);
    });

    expect(deckA.getAttribute('src')).toBe(outSrcBefore);
    expect(deckB.getAttribute('src')).toBe(inSrcBefore);
    expect(srcWritesFor(deckA)).toBe(outWritesBefore);
    expect(srcWritesFor(deckB)).toBe(inWritesBefore);
    expect(loadsFor(deckA)).toBe(outLoadsBefore);
    expect(loadsFor(deckB)).toBe(inLoadsBefore);

    const playsAfterEnded = playLog.slice(playLogStart);
    expect(playsAfterEnded.length).toBeGreaterThanOrEqual(1);
    expect(playsAfterEnded[0]).toBe(deckB);
    expect(playsAfterEnded.every((el) => el === deckB)).toBe(true);

    const state = usePlayer.getState();
    expect(state.currentSong?.id).toBe('b');
    expect(state.queueIndex).toBe(1);
    expect(state.status).toBe('playing');
    expect(state.currentTime).toBe(0);
    expect(mediaMetadataInits.at(-1)).toMatchObject({ title: 'Song b' });

    // Outgoing scrobbled once (100% natural end), not again by effects.
    expect(scrobblePaths('a')).toHaveLength(1);
    expect(apiMock).toHaveBeenCalledWith('/songs/a/scrobble', expect.objectContaining({
      body: JSON.stringify({ client: 'web', source: 'web', durationListened: 100, completion: 100 }),
    }));

    // Incoming scrobbles at threshold and not again when it later ends.
    deckB.currentTime = 50;
    fireEvent.timeUpdate(deckB);
    expect(scrobblePaths('b')).toHaveLength(1);
    act(() => {
      fireEvent.ended(deckB);
    });
    expect(scrobblePaths('b')).toHaveLength(1);
  });

  it('uses preload=1 URLs for standby buffering, posts the now-playing beacon once at handoff, and skips it in share mode', () => {
    const { deckA, deckB } = renderDecks({ userId: 'user-1' });
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
      usePlayer.setState({ currentTime: 80 });
    });

    const preloadSrc = deckB.getAttribute('src')!;
    const preloadUrl = new URL(preloadSrc, 'http://localhost');
    const mainUrl = new URL(deckA.getAttribute('src')!, 'http://localhost');
    expect(preloadUrl.searchParams.get('preload')).toBe('1');
    expect(preloadUrl.searchParams.get('c')).toBeTruthy();
    expect(preloadUrl.searchParams.get('c')).toBe(mainUrl.searchParams.get('c'));
    expect(preloadUrl.searchParams.get('transcodeFallback')).toBe('0');
    expect(apiMock.mock.calls.some(([p]) => String(p).startsWith('/me/now-playing'))).toBe(false);

    act(() => {
      fireEvent.ended(deckA);
    });

    const beacons = apiMock.mock.calls.filter(([p]) => String(p).startsWith('/me/now-playing'));
    expect(beacons).toHaveLength(1);
    const [beaconPath, beaconInit] = beacons[0];
    const beaconUrl = new URL(String(beaconPath), 'http://localhost');
    expect(beaconUrl.pathname).toBe('/me/now-playing');
    expect(beaconUrl.searchParams.get('c')).toBe(preloadUrl.searchParams.get('c'));
    expect(beaconInit).toMatchObject({ method: 'POST', body: JSON.stringify({ songId: 'b' }) });

    cleanup();
    resetPlayer();
    apiMock.mockClear();
    window.history.replaceState(null, '', '/?shareToken=guest-share-token');
    const guest = renderDecks({ userId: 'user-1' });
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
      usePlayer.setState({ currentTime: 80 });
    });
    const guestPreloadUrl = new URL(guest.deckB.getAttribute('src')!, 'http://localhost');
    expect(guestPreloadUrl.pathname).toBe('/api/stream/b');
    expect(guestPreloadUrl.searchParams.get('share')).toBe('guest-share-token');
    expect(guestPreloadUrl.searchParams.get('preload')).toBe('1');
    act(() => {
      fireEvent.ended(guest.deckA);
    });
    expect(usePlayer.getState().currentSong?.id).toBe('b');
    expect(apiMock.mock.calls.some(([p]) => String(p).startsWith('/me/now-playing'))).toBe(false);
  });

  it('never plays a stale prefetched track when the queue target changes before ended', () => {
    const { deckA, deckB } = renderDecks();
    const a = song('a'), b = song('b'), c = song('c');
    act(() => {
      usePlayer.getState().playQueue([a, b, c], 0);
      usePlayer.setState({ currentTime: 80 });
    });
    expect(deckB.getAttribute('src')).toContain('id=b');
    const playStart = playLog.length;

    // Mutate queue order and fire ended in one batch so the ended guard sees
    // the fresh target (c) before the preload effect can swap standby src.
    act(() => {
      usePlayer.setState({ queue: [a, c, b] });
      fireEvent.ended(deckA);
    });

    const afterPlays = playLog.slice(playStart);
    expect(afterPlays).not.toContain(deckB);
    expect(usePlayer.getState().currentSong?.id).toBe('c');
    expect(usePlayer.getState().queueIndex).toBe(1);
    const activeSrc = new URL(deckA.getAttribute('src')!, 'http://localhost');
    expect(activeSrc.searchParams.get('id')).toBe('c');
    expect(activeSrc.searchParams.get('preload')).toBeNull();
  });

  it('isolates standby errors while current track plays and falls back to normal non-preload stream at ended', () => {
    const { deckA, deckB } = renderDecks({ userId: 'user-1' });
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
      usePlayer.setState({ currentTime: 80 });
    });
    const statusBeforeError = usePlayer.getState().status;
    mockNotify.mockClear();

    fireEvent.error(deckB);
    expect(usePlayer.getState().status).toBe(statusBeforeError);
    expect(usePlayer.getState().currentSong?.id).toBe('a');
    expect(mockNotify).not.toHaveBeenCalled();

    const playStart = playLog.length;
    act(() => {
      fireEvent.ended(deckA);
    });

    expect(usePlayer.getState().currentSong?.id).toBe('b');
    expect(playLog.slice(playStart)).not.toContain(deckB);
    const fallbackSrc = new URL(deckA.getAttribute('src')!, 'http://localhost');
    expect(fallbackSrc.searchParams.get('id')).toBe('b');
    expect(fallbackSrc.searchParams.get('preload')).toBeNull();
    expect(playLog.slice(playStart)).toContain(deckA);
  });

  it('seeks the new active deck after handoff and ignores events from the inactive deck', () => {
    const { deckA, deckB } = renderDecks();
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
      usePlayer.setState({ currentTime: 80 });
    });
    act(() => {
      fireEvent.ended(deckA);
    });
    const outgoingTimeAfterHandoff = deckA.currentTime;

    act(() => {
      usePlayer.getState().seek(25);
    });
    expect(deckB.currentTime).toBe(25);
    expect(deckA.currentTime).toBe(outgoingTimeAfterHandoff);

    const durationBefore = usePlayer.getState().duration;
    const statusBefore = usePlayer.getState().status;
    mockNotify.mockClear();
    deckA.currentTime = 33;
    Object.defineProperty(deckA, 'duration', { value: 999, configurable: true });
    act(() => {
      fireEvent.timeUpdate(deckA);
      fireEvent.loadedMetadata(deckA);
      fireEvent.waiting(deckA);
      fireEvent.error(deckA);
      fireEvent.ended(deckA);
    });
    expect(usePlayer.getState().currentTime).toBe(25);
    expect(usePlayer.getState().duration).toBe(durationBefore);
    expect(usePlayer.getState().status).toBe(statusBefore);
    expect(usePlayer.getState().currentSong?.id).toBe('b');
    expect(mockNotify).not.toHaveBeenCalled();

    act(() => {
      getActionHandler('seekto')?.({ seekTime: 42 });
    });
    expect(deckB.currentTime).toBe(42);
  });

  it('syncs volume on both decks', () => {
    const { container } = render(<AudioController />);
    const decks = Array.from(container.querySelectorAll('audio')) as HTMLAudioElement[];
    act(() => {
      usePlayer.getState().playQueue([song('a')], 0);
      usePlayer.getState().setVolume(0.35);
    });
    expect(decks).toHaveLength(2);
    expect(decks[0].volume).toBeCloseTo(0.35);
    expect(decks[1].volume).toBeCloseTo(0.35);
  });

  it('repeat-one replays the same element without src or load(), re-arms scrobble, and queue end with repeat off goes idle', () => {
    const { deckA } = renderDecks();
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
      usePlayer.setState({ repeat: 'one' });
    });
    const writesBefore = srcWritesFor(deckA);
    const loadsBefore = loadsFor(deckA);

    act(() => {
      fireEvent.ended(deckA);
    });

    expect(usePlayer.getState().currentSong?.id).toBe('a');
    expect(usePlayer.getState().status).toBe('playing');
    expect(usePlayer.getState().currentTime).toBe(0);
    expect(deckA.currentTime).toBe(0);
    expect(srcWritesFor(deckA)).toBe(writesBefore);
    expect(loadsFor(deckA)).toBe(loadsBefore);
    expect(scrobblePaths('a')).toHaveLength(1);

    deckA.currentTime = 60;
    fireEvent.timeUpdate(deckA);
    expect(scrobblePaths('a')).toHaveLength(2);

    // End of queue without repeat advances to idle instead of restarting.
    act(() => {
      usePlayer.setState({ repeat: 'off' });
      usePlayer.getState().playQueue([song('solo')], 0);
    });
    const soloWrites = srcWritesFor(deckA);
    act(() => {
      fireEvent.ended(deckA);
    });
    expect(usePlayer.getState().status).toBe('idle');
    expect(usePlayer.getState().currentSong?.id).toBe('solo');
    expect(srcWritesFor(deckA)).toBe(soloWrites);
  });

  it('preserves sleep-timer endOfTrack and manual skip semantics', () => {
    const { deckA, deckB } = renderDecks();
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
      usePlayer.setState({ currentTime: 80 });
      usePlayer.getState().setSleepTimer('endOfTrack');
    });
    act(() => {
      fireEvent.ended(deckA);
    });
    expect(usePlayer.getState().status).toBe('paused');
    expect(usePlayer.getState().sleepTimer.mode).toBe('off');
    expect(mockNotify).toHaveBeenCalledWith(expect.any(String), 'info');

    // Manual next on active deck B loads normal stream on that active element.
    act(() => {
      usePlayer.getState().playQueue([song('a'), song('b')], 0);
    });
    act(() => {
      usePlayer.getState().next();
    });
    expect(usePlayer.getState().currentSong?.id).toBe('b');
    const activeSrc = new URL(deckB.getAttribute('src')!, 'http://localhost');
    expect(activeSrc.searchParams.get('id')).toBe('b');
    expect(activeSrc.searchParams.get('preload')).toBeNull();
  });
});
