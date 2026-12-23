// Controller regression harness. In default jsdom (no window.AudioContext)
// the controller uses its single progressive <audio> fallback path; the second
// half injects a deterministic fake AudioEngineHandle to exercise the Web Audio
// integration path without real threads or network.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { AudioController, type AudioEngineHandle } from './AudioController.js';
import type { WebAudioEngineCallbacks } from './webAudioEngine.js';
import { usePlayer, resetPlayer, type PlayerSong } from '../../stores/playerStore.js';
import { api } from '../../lib/api.js';

const mockNotify = vi.hoisted(() => vi.fn());

vi.mock('../../lib/api.js', () => ({
  api: vi.fn(),
}));

vi.mock('../../contexts/NotificationContext.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children,

  useNotification: () => ({ notify: mockNotify }),
}));

vi.mock('../../hooks/useAutoDj.js', () => ({
  useAutoDj: vi.fn(),
}));

const apiMock = vi.mocked(api);

const playMock = vi.fn<() => Promise<void>>();
const pauseMock = vi.fn();
const loadMock = vi.fn();

const mediaSessionStub = {
  metadata: null as unknown,
  playbackState: 'none' as string,
  setActionHandler: vi.fn(),
  setPositionState: vi.fn(),
};
const mediaMetadataInits: unknown[] = [];

class MediaMetadataMock {
  constructor(init: unknown) {
    mediaMetadataInits.push(init);
  }
}

function getActionHandler(action: string): (() => void) | undefined {
  const call = mediaSessionStub.setActionHandler.mock.calls.find(([a]) => a === action);
  return call?.[1] as (() => void) | undefined;
}

function createSong(id: string, duration = 100): PlayerSong {
  return { id, title: `Song ${id}`, duration, artistName: `Artist ${id}` } as PlayerSong;
}

function renderFallbackController(props?: { userId?: string }) {
  const { container, unmount, rerender } = render(<AudioController {...props} />);
  const audio = container.querySelector('audio') as HTMLAudioElement;
  if (!audio) throw new Error('expected fallback <audio> element');
  return { audio, unmount, rerender };
}

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = playMock as unknown as () => Promise<void>;
  window.HTMLMediaElement.prototype.pause = pauseMock as () => void;
  window.HTMLMediaElement.prototype.load = loadMock as () => void;
  Object.defineProperty(window.HTMLMediaElement.prototype, 'canPlayType', {
    value: () => 'maybe',
  });
  Object.defineProperty(window.HTMLMediaElement.prototype, 'currentTime', {
    configurable: true,
    get(this: HTMLMediaElement) {
      return (this as unknown as { __ct?: number }).__ct ?? 0;
    },
    set(this: HTMLMediaElement, value: number) {
      (this as unknown as { __ct?: number }).__ct = value;
    },
  });
  Object.defineProperty(window.HTMLMediaElement.prototype, 'duration', {
    configurable: true,
    get(this: HTMLMediaElement) {
      return (this as unknown as { __dur?: number }).__dur ?? NaN;
    },
    set(this: HTMLMediaElement, value: number) {
      (this as unknown as { __dur?: number }).__dur = value;
    },
  });

  Object.defineProperty(navigator, 'mediaSession', {
    value: mediaSessionStub,
    configurable: true,
  });
  vi.stubGlobal('MediaMetadata', MediaMetadataMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (window as unknown as Record<string, unknown>).AudioContext;
});

beforeEach(() => {
  vi.useFakeTimers();
  resetPlayer();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  mockNotify.mockClear();
  apiMock.mockReset();
  apiMock.mockResolvedValue(undefined as never);
  playMock.mockReset();
  playMock.mockResolvedValue(undefined);
  pauseMock.mockClear();
  loadMock.mockClear();
  mediaSessionStub.metadata = null;
  mediaSessionStub.playbackState = 'none';
  mediaSessionStub.setActionHandler.mockClear();
  mediaSessionStub.setPositionState.mockClear();
  mediaMetadataInits.length = 0;
});

describe('progressive <audio> fallback (no Web Audio constructor)', () => {
  it('F13: surfaces an error when a stall outlives the deadline', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a')], 0);
    });

    fireEvent.waiting(audio);
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    expect(usePlayer.getState().status).toBe('error');
    expect(mockNotify).toHaveBeenCalledWith('Playback stalled — check your connection', 'error');
  });

  it('F13: does not surface a stall error when the user pauses while buffering', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a')], 0);
    });

    fireEvent.waiting(audio);
    act(() => {
      usePlayer.getState().pause();
    });
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    expect(usePlayer.getState().status).toBe('paused');
    expect(mockNotify).not.toHaveBeenCalledWith('Playback stalled — check your connection', 'error');
  });

  it('F13: element-initiated pause syncs the store and Media Session to paused', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a')], 0);
    });
    fireEvent.playing(audio);
    expect(usePlayer.getState().status).toBe('playing');

    fireEvent.pause(audio);

    expect(usePlayer.getState().status).toBe('paused');
    expect(mediaSessionStub.playbackState).toBe('paused');
  });

  it('posts scrobble at 50% with percentage payload', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a', 300)], 0);
    });

    audio.currentTime = 149;
    fireEvent.timeUpdate(audio);
    expect(apiMock).not.toHaveBeenCalled();

    audio.currentTime = 150;
    fireEvent.timeUpdate(audio);

    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledWith('/songs/a/scrobble', {
      method: 'POST',
      body: JSON.stringify({ client: 'web', source: 'web', durationListened: 150, completion: 50 }),
    });
  });

  it('scrobbles once per play-through and re-arms on same-song replay (F14)', () => {
    const { audio } = renderFallbackController();
    const song = createSong('a');
    act(() => {
      usePlayer.getState().playQueue([song], 0);
    });

    audio.currentTime = 60;
    fireEvent.timeUpdate(audio);
    expect(apiMock).toHaveBeenCalledTimes(1);

    act(() => {
      usePlayer.getState().playNow(song);
    });
    expect(usePlayer.getState().playSession).toBe(2);
    expect(audio.currentTime).toBe(0);

    audio.currentTime = 60;
    fireEvent.timeUpdate(audio);
    expect(apiMock).toHaveBeenCalledTimes(2);
    expect(apiMock).toHaveBeenLastCalledWith('/songs/a/scrobble', {
      method: 'POST',
      body: JSON.stringify({ client: 'web', source: 'web', durationListened: 60, completion: 60 }),
    });
  });

  it('re-arms scrobbling when play() restarts from queue-end idle (F14)', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a')], 0);
    });
    audio.currentTime = 60;
    fireEvent.timeUpdate(audio);
    expect(apiMock).toHaveBeenCalledTimes(1);

    act(() => {
      usePlayer.getState().setStatus('idle');
      usePlayer.getState().play();
    });
    audio.currentTime = 60;
    fireEvent.timeUpdate(audio);
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it('repeat-one on fallback element scrobbles twice across the replay', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a')], 0);
      usePlayer.setState({ repeat: 'one' });
    });
    audio.currentTime = 60;
    fireEvent.timeUpdate(audio);
    expect(apiMock).toHaveBeenCalledTimes(1);

    fireEvent.ended(audio);
    expect(usePlayer.getState().currentSong?.id).toBe('a');
    expect(usePlayer.getState().status).toBe('playing');

    audio.currentTime = 60;
    fireEvent.timeUpdate(audio);
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it('scrobbles 100% and advances via canonical onEnded on fallback element end', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a'), createSong('b')], 0);
    });

    fireEvent.ended(audio);

    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledWith('/songs/a/scrobble', {
      method: 'POST',
      body: JSON.stringify({ client: 'web', source: 'web', durationListened: 100, completion: 100 }),
    });
    expect(usePlayer.getState().currentSong?.id).toBe('b');
    const url = new URL(audio.getAttribute('src')!, 'http://localhost');
    expect(url.searchParams.get('id')).toBe('b');
    expect(url.searchParams.get('preload')).toBeNull();
    expect(url.searchParams.get('c')).toBeTruthy();
    expect(url.searchParams.get('transcodeFallback')).toBe('0');
    fireEvent.playing(audio);
    expect(usePlayer.getState().status).toBe('playing');
  });

  it('uses a single progressive <audio> element with non-preload stream URL', () => {
    const { container, audio } = (() => {
      const view = render(<AudioController />);
      return { ...view, audio: view.container.querySelector('audio')! };
    })();
    expect(container.querySelectorAll('audio')).toHaveLength(1);
    act(() => {
      usePlayer.getState().playQueue([createSong('a'), createSong('b')], 0);
    });
    const params = new URL(audio.getAttribute('src')!, 'http://localhost').searchParams;
    expect(params.get('id')).toBe('a');
    expect(params.get('preload')).toBeNull();
    expect(params.get('c')).toBeTruthy();
  });

  it('publishes Media Session metadata, playback state, and routes hardware actions', () => {
    const { audio } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a'), createSong('b')], 0);
    });
    expect(mediaMetadataInits).toHaveLength(1);
    expect(mediaMetadataInits[0]).toEqual(expect.objectContaining({ title: 'Song a', artist: 'Artist a' }));

    fireEvent.playing(audio);
    expect(mediaSessionStub.playbackState).toBe('playing');
    act(() => usePlayer.getState().pause());
    expect(mediaSessionStub.playbackState).toBe('paused');
    expect(mediaSessionStub.setPositionState).toHaveBeenCalledWith(expect.objectContaining({ duration: 100 }));
  });

  it('clears Media Session handlers on unmount and nexttrack drives store', () => {
    const { unmount } = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue([createSong('a'), createSong('b')], 0);
    });
    act(() => {
      getActionHandler('nexttrack')?.();
    });
    expect(usePlayer.getState().currentSong?.id).toBe('b');
    unmount();
    expect(mediaSessionStub.setActionHandler).toHaveBeenCalledWith('play', null);
  });

  it('blocked autoplay on fallback pauses with friendly notification; abort is swallowed', async () => {
    const { audio } = renderFallbackController();
    playMock.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    act(() => {
      usePlayer.getState().playQueue([createSong('a')], 0);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(usePlayer.getState().status).toBe('paused');
    expect(mockNotify).toHaveBeenCalledWith('Press play to start playback', 'info');

    playMock.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
    act(() => {
      usePlayer.getState().playQueue([createSong('b')], 0);
    });
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.playing(audio);
    expect(usePlayer.getState().status).toBe('playing');
  });

  it('media element error skips ahead, stops after bounded run, resets on healthy play', () => {
    const { audio } = renderFallbackController();
    const songs = Array.from({ length: 8 }, (_, i) => createSong(`s${i}`));
    act(() => {
      usePlayer.getState().playQueue(songs, 0, true);
    });

    fireEvent.error(audio);
    expect(usePlayer.getState().queueIndex).toBeGreaterThan(0);
    expect(usePlayer.getState().status).toBe('loading');
    expect(mockNotify).toHaveBeenCalledWith('Skipped a track that could not be played', 'info');
    fireEvent.playing(audio);
    expect(usePlayer.getState().status).toBe('playing');

    cleanup();
    resetPlayer();
    mockNotify.mockClear();
    const second = renderFallbackController();
    act(() => {
      usePlayer.getState().playQueue(songs, 0, true);
    });
    for (let i = 0; i < 5; i += 1) fireEvent.error(second.audio);
    expect(usePlayer.getState().status).toBe('error');
    expect(mockNotify).toHaveBeenLastCalledWith('Could not play track', 'error');
  });
});

interface FakeEngineHarness {
  handle: AudioEngineHandle;
  callbacks: WebAudioEngineCallbacks;
  position: number;
  activeSongId: string | null;
  loadAndPlay: ReturnType<typeof vi.fn>;
  seek: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
  setVolume: ReturnType<typeof vi.fn>;
  setReplayGain: ReturnType<typeof vi.fn>;
  setNextTarget: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  engineFactory: NonNullable<Parameters<typeof AudioController>[0]>['engineFactory'];
}

function makeFakeEngineFactory(): FakeEngineHarness {
  const harness = {} as FakeEngineHarness;
  const handle: AudioEngineHandle = {
    loadAndPlay: vi.fn(async (songId: string, opts?: { offsetSeconds?: number; autoplay?: boolean }) => {
      harness.activeSongId = songId;
      harness.position = opts?.offsetSeconds ?? 0;
      if (opts?.autoplay !== false) harness.callbacks?.onAudibleTrackStart?.(songId);
    }),
    setNextTarget: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    stop: vi.fn(),
    seek: vi.fn((s: number) => { harness.position = s; }),
    getPosition: () => harness.position,
    getDuration: () => usePlayer.getState().duration || 100,
    getActiveSongId: () => harness.activeSongId,
    isPlaying: () => true,
    setVolume: vi.fn(),
    setReplayGain: vi.fn(),
    resumeContext: vi.fn(),
    getAudioContext: () => null,
    getUserVolumeGain: () => null,
    getCurrentEndCtxTime: () => null,
    getScheduledNextInfo: () => null,
    dispose: vi.fn(),
  };
  harness.handle = handle;
  harness.position = 0;
  harness.activeSongId = null;
  harness.loadAndPlay = handle.loadAndPlay as FakeEngineHarness['loadAndPlay'];
  harness.seek = handle.seek as ReturnType<typeof vi.fn>;
  harness.pause = handle.pause as ReturnType<typeof vi.fn>;
  harness.play = handle.play as ReturnType<typeof vi.fn>;
  harness.setVolume = handle.setVolume as ReturnType<typeof vi.fn>;
  harness.setReplayGain = handle.setReplayGain as ReturnType<typeof vi.fn>;
  harness.setNextTarget = handle.setNextTarget as ReturnType<typeof vi.fn>;
  harness.dispose = handle.dispose as ReturnType<typeof vi.fn>;
  harness.engineFactory = vi.fn((args: { callbacks: WebAudioEngineCallbacks }) => {
    harness.callbacks = args.callbacks;
    return handle;
  });
  return harness;
}

describe('Web Audio engine integration (injected engine seam)', () => {
  let h: FakeEngineHarness;

  beforeEach(async () => {
    (window as unknown as Record<string, unknown>).AudioContext = class {};
    h = makeFakeEngineFactory();
  });

  async function renderEngine(props?: { userId?: string; replayGainMode?: 'off' | 'track' | 'album' }) {
    const view = render(<AudioController {...props} engineFactory={h.engineFactory} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    return { ...view, audio: view.container.querySelector('audio') as HTMLAudioElement };
  }

  it('plays via engine without setting <audio> src, reports audible start once via now-playing beacon, and scrobbles on engine positions', async () => {
    const { audio } = await renderEngine({ userId: 'u1' });
    act(() => {
      usePlayer.getState().playQueue([createSong('a', 200), createSong('b', 200)], 0);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(h.loadAndPlay).toHaveBeenCalledTimes(1);
    expect(h.loadAndPlay.mock.calls[0][0]).toBe('a');
    expect(audio.getAttribute('src')).toBeNull();

    const beaconsAtStart = apiMock.mock.calls.filter(([p]) => String(p).startsWith('/me/now-playing'));
    expect(beaconsAtStart).toHaveLength(1);
    expect(String(beaconsAtStart[0][0])).toContain('c=');
    expect(beaconsAtStart[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ songId: 'a' }) });

    act(() => {
      h.callbacks.onPosition?.('a', 99);
    });
    expect(apiMock.mock.calls.filter(([p]) => String(p).endsWith('/scrobble'))).toHaveLength(0);
    act(() => {
      h.callbacks.onPosition?.('a', 100);
    });
    expect(usePlayer.getState().currentTime).toBe(100);
    expect(apiMock).toHaveBeenCalledWith('/songs/a/scrobble', expect.objectContaining({
      body: JSON.stringify({ client: 'web', source: 'web', durationListened: 100, completion: 50 }),
    }));
    // Duplicate position tick never double-scrobbles.
    act(() => {
      h.callbacks.onPosition?.('a', 110);
    });
    expect(apiMock.mock.calls.filter(([p]) => String(p).endsWith('/scrobble'))).toHaveLength(1);
  });

  it('engine boundary handoff advances store once, never re-triggers loadAndPlay, scrobbles outgoing 100%, posts incoming beacon once', async () => {
    await renderEngine({ userId: 'u1' });
    act(() => {
      usePlayer.getState().playQueue([createSong('a', 100), createSong('b', 80)], 0);
    });
    await act(async () => {
      await Promise.resolve();
    });
    h.activeSongId = 'b'; // engine clock has switched voices before store sync

    act(() => {
      h.callbacks.onBoundaryHandoff?.({
        outgoingSongId: 'a',
        outgoingDurationSeconds: 100,
        nextSongId: 'b',
        nextDurationSeconds: 80,
        positionSeconds: 0.15,
        isRepeatOne: false,
      });
    });
    await act(async () => {
      await Promise.resolve();
    });

    const st = usePlayer.getState();
    expect(st.currentSong?.id).toBe('b');
    expect(st.queueIndex).toBe(1);
    expect(st.status).toBe('playing');
    expect(st.currentTime).toBeCloseTo(0.15, 9);
    expect(st.duration).toBe(80);
    expect(h.loadAndPlay).toHaveBeenCalledTimes(1); // no reload of handed-off track

    act(() => {
      h.callbacks.onAudibleTrackStart?.('b');
    });
    const scrobblesA = apiMock.mock.calls.filter(([p]) => p === '/songs/a/scrobble');
    expect(scrobblesA).toHaveLength(1);
    expect(String(scrobblesA[0][1]?.body)).toContain('"completion":100');
    const beaconsB = apiMock.mock.calls.filter(([p, o]) => String(p).startsWith('/me/now-playing') && String(o?.body).includes('"songId":"b"') && String(o?.method) === 'POST');
    expect(beaconsB).toHaveLength(1);
    expect(mediaMetadataInits.at(-1)).toEqual(expect.objectContaining({ title: 'Song b' }));
  });

  it('shuffle + repeat-all boundary handoff lands on exact pre-scheduled track index', async () => {
    await renderEngine({ userId: 'u1' });
    const songs = [createSong('q0'), createSong('q1'), createSong('q2'), createSong('q3')];
    act(() => {
      usePlayer.getState().playQueue(songs, 0);
      usePlayer.setState({ shuffle: true, repeat: 'all', shuffledIndices: [1, 3, 0, 2], queueIndex: 1, currentSong: songs[1] });
    });
    await act(async () => { await Promise.resolve(); });

    // Current store index 1 is last? position of 1 in [1,3,0,2] is 0 -> next in shuffle is 3.
    act(() => {
      h.activeSongId = 'q3';
      h.callbacks.onBoundaryHandoff?.({
        outgoingSongId: 'q1',
        outgoingDurationSeconds: 100,
        nextSongId: 'q3',
        nextDurationSeconds: 100,
        positionSeconds: 0,
        isRepeatOne: false,
      });
    });
    expect(usePlayer.getState().currentSong?.id).toBe('q3');
    expect(usePlayer.getState().queueIndex).toBe(3);
  });

  it('queue end callback scrobbles 100% and transitions store to idle', async () => {
    await renderEngine({ userId: 'u1' });
    act(() => {
      usePlayer.getState().playQueue([createSong('solo', 50)], 0);
    });
    await act(async () => { await Promise.resolve(); });

    act(() => {
      h.callbacks.onQueueEnd?.({ songId: 'solo', durationSeconds: 50 });
    });
    expect(usePlayer.getState().status).toBe('idle');
    expect(apiMock).toHaveBeenCalledWith('/songs/solo/scrobble', expect.objectContaining({
      body: expect.stringContaining('"completion":100'),
    }));
  });

  it('routes external seek, pause/resume, and volume/gain updates to engine', async () => {
    await renderEngine({ replayGainMode: 'track' });
    act(() => {
      usePlayer.getState().playQueue([{ ...createSong('a'), replayGain: -6 } as PlayerSong], 0);
    });
    await act(async () => { await Promise.resolve(); });

    act(() => usePlayer.getState().seek(42));
    expect(h.seek).toHaveBeenCalledWith(42);

    act(() => usePlayer.getState().pause());
    expect(h.pause).toHaveBeenCalled();
    act(() => usePlayer.getState().play());
    expect(h.play).toHaveBeenCalled();

    act(() => usePlayer.getState().setVolume(0));
    expect(h.setVolume).toHaveBeenLastCalledWith(0);
    expect(h.setReplayGain).toHaveBeenCalledWith(Math.pow(10, -6 / 20));
  });

  it('decode failure of current track switches cleanly to non-preload progressive <audio> stream', async () => {
    const { audio } = await renderEngine({ userId: 'u1' });
    act(() => {
      usePlayer.getState().playQueue([createSong('wma'), createSong('b')], 0);
    });
    await act(async () => { await Promise.resolve(); });
    apiMock.mockClear();

    act(() => {
      h.callbacks.onCurrentTrackUnavailable?.('wma');
    });

    const url = new URL(audio.getAttribute('src')!, 'http://localhost');
    expect(url.pathname).toBe('/rest/stream.view');
    expect(url.searchParams.get('id')).toBe('wma');
    expect(url.searchParams.get('preload')).toBeNull();
    expect(playMock).toHaveBeenCalled();
    // Fallback stream records now-playing via server RecordStream on GET: no POST beacon.
    expect(apiMock.mock.calls.some(([p]) => String(p).startsWith('/me/now-playing'))).toBe(false);
  });

  it('next decode failure at boundary advances store and loads progressive fallback without double now-playing POST', async () => {
    const { audio } = await renderEngine({ userId: 'u1' });
    act(() => {
      usePlayer.getState().playQueue([createSong('a', 10), createSong('wma', 10)], 0);
    });
    await act(async () => { await Promise.resolve(); });
    apiMock.mockClear();

    act(() => {
      h.callbacks.onNextTrackUnavailable?.({
        outgoingSongId: 'a',
        nextSongId: 'wma',
        outgoingDurationSeconds: 10,
      });
    });

    expect(usePlayer.getState().currentSong?.id).toBe('wma');
    const url = new URL(audio.getAttribute('src')!, 'http://localhost');
    expect(url.searchParams.get('id')).toBe('wma');
    expect(url.searchParams.get('preload')).toBeNull();
    expect(scrobbleCount('a')).toBe(1);
    const fallbackBeacons = apiMock.mock.calls.filter(([p, o]) =>
      String(p).startsWith('/me/now-playing') && String(o?.body).includes('"songId":"wma"'));
    expect(fallbackBeacons).toHaveLength(0);
  });

  it('repeat-one handoff re-arms scrobble without reload; sleep-timer endOfTrack pauses at boundary', async () => {
    await renderEngine({ userId: 'u1' });
    act(() => {
      usePlayer.getState().playQueue([createSong('a', 100), createSong('b', 100)], 0);
      usePlayer.setState({ repeat: 'one' });
    });
    await act(async () => { await Promise.resolve(); });

    act(() => {
      h.callbacks.onPosition?.('a', 60);
    });
    expect(scrobbleCount('a')).toBe(1);

    act(() => {
      h.callbacks.onBoundaryHandoff?.({
        outgoingSongId: 'a',
        outgoingDurationSeconds: 100,
        nextSongId: 'a',
        nextDurationSeconds: 100,
        positionSeconds: 0,
        isRepeatOne: true,
      });
    });
    expect(usePlayer.getState().status).toBe('playing');
    expect(h.loadAndPlay).toHaveBeenCalledTimes(1);
    act(() => {
      h.callbacks.onPosition?.('a', 60);
    });
    expect(scrobbleCount('a')).toBe(2);

    act(() => {
      usePlayer.setState({ repeat: 'off' });
      usePlayer.getState().setSleepTimer('endOfTrack');
    });
    act(() => {
      h.callbacks.onBoundaryHandoff?.({
        outgoingSongId: 'a',
        outgoingDurationSeconds: 100,
        nextSongId: 'b',
        nextDurationSeconds: 100,
        positionSeconds: 0,
        isRepeatOne: false,
      });
    });
    expect(usePlayer.getState().status).toBe('paused');
    expect(usePlayer.getState().sleepTimer.mode).toBe('off');
    expect(mockNotify).toHaveBeenCalledWith(expect.any(String), 'info');
  });

  it('guest/share sessions do not post now-playing beacons from engine audible starts', async () => {
    window.history.replaceState(null, '', '/?shareToken=tok-share');
    await renderEngine({ userId: 'u1' });
    act(() => {
      usePlayer.getState().playQueue([createSong('a')], 0);
    });
    await act(async () => { await Promise.resolve(); });
    act(() => {
      h.callbacks.onAudibleTrackStart?.('a');
    });
    expect(apiMock.mock.calls.some(([p]) => String(p).startsWith('/me/now-playing'))).toBe(false);
  });

  function scrobbleCount(id: string): number {
    return apiMock.mock.calls.filter(([p]) => p === `/songs/${id}/scrobble`).length;
  }
});
