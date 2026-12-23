import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { AudioController, type AudioControllerProps } from './AudioController.js';
import { WebAudioEngine, type AudioBufferLike, type AudioContextLike } from './webAudioEngine.js';
import { usePlayer, resetPlayer, getNextSong, type PlayerSong } from '../../stores/playerStore.js';
import { api } from '../../lib/api.js';

vi.mock('../../lib/api.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children, api: vi.fn() }));
vi.mock('../../contexts/NotificationContext.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children,

  useNotification: () => ({ notify: vi.fn() }),
}));
vi.mock('../../hooks/useAutoDj.js', () => ({ useAutoDj: vi.fn() }));

const apiMock = vi.mocked(api);

interface FakeSource {
  buffer: AudioBufferLike | null;
  onended: (() => void) | null;
  startCalls: Array<{ when?: number; offset?: number }>;
  stopCalls: number;
  start(when?: number, offset?: number): void;
  stop(): void;
  connect(target: unknown): void;
  disconnect(): void;
}

function createFakeCtx() {
  const sources: FakeSource[] = [];
  const gains: Array<{ gain: { value: number }; connect: (t: unknown) => void; disconnect: () => void }> = [];
  const destination = { kind: 'destination' };
  const ctx = {
    currentTime: 0,
    state: 'running',
    sampleRate: 48000,
    destination,
    sources,
    gains,
    resume: vi.fn(async () => { ctx.state = 'running'; }),
    createGain() {
      const g = { gain: { value: 1 }, connections: [] as unknown[], connect(t: unknown) { this.connections.push(t); }, disconnect() {} };
      gains.push(g);
      return g;
    },
    createBufferSource(): FakeSource {
      const s: FakeSource = {
        buffer: null,
        onended: null,
        startCalls: [],
        stopCalls: 0,
        start(when?: number, offset?: number) { this.startCalls.push({ when, offset }); },
        stop() { this.stopCalls += 1; },
        connect() {},
        disconnect() {},
      };
      sources.push(s);
      return s;
    },
  };
  return ctx;
}

function song(id: string, duration = 10): PlayerSong {
  return { id, title: `Song ${id}`, duration, artistName: `Artist ${id}` } as PlayerSong;
}

function fakeAudioBuffer(durationSeconds: number): AudioBufferLike {
  return { length: Math.round(durationSeconds * 48000), duration: durationSeconds, numberOfChannels: 2 };
}

function extractSongIdFromStreamUrl(url: string): string {
  const u = new URL(url, 'http://localhost');
  const restId = u.searchParams.get('id');
  if (restId) return restId;
  return decodeURIComponent(u.pathname.split('/api/stream/')[1] ?? '');
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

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

let currentCtx = createFakeCtx();
let byteMap = new WeakMap<ArrayBuffer, string>();
let buffersBySong: Record<string, AudioBufferLike> = {};
let decodeRejects = new Set<string>();
let customFetch: ((songId: string, signal: AbortSignal) => Promise<ArrayBuffer>) | null = null;
let fetchUrls: string[] = [];
let lastEngine: WebAudioEngine | null = null;

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    return Promise.resolve();
  };
  window.HTMLMediaElement.prototype.pause = function () {};
  window.HTMLMediaElement.prototype.load = function () {};
  Object.defineProperty(window.HTMLMediaElement.prototype, 'currentTime', {
    configurable: true,
    get(this: HTMLMediaElement) { return (this as unknown as { __ct?: number }).__ct ?? 0; },
    set(this: HTMLMediaElement, v: number) { (this as unknown as { __ct?: number }).__ct = v; },
  });
  Object.defineProperty(window.HTMLMediaElement.prototype, 'duration', {
    configurable: true,
    get(this: HTMLMediaElement) { return (this as unknown as { __dur?: number }).__dur ?? NaN; },
    set(this: HTMLMediaElement, v: number) { (this as unknown as { __dur?: number }).__dur = v; },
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
  apiMock.mockReset();
  apiMock.mockResolvedValue({ ok: true } as never);

  currentCtx = createFakeCtx();
  byteMap = new WeakMap();
  buffersBySong = {};
  decodeRejects = new Set();
  customFetch = null;
  fetchUrls = [];
  lastEngine = null;
  mediaSessionStub.metadata = null;
  mediaSessionStub.playbackState = 'none';
  mediaMetadataInits.length = 0;

  (window as unknown as Record<string, unknown>).AudioContext = class {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (window as unknown as Record<string, unknown>).AudioContext;
});

function getLiveNextTarget() {
  const s = usePlayer.getState();
  if (s.repeat === 'one') return { songId: s.currentSong?.id ?? null, repeatOne: true };
  const next = getNextSong(s);
  return { songId: next?.id ?? null, repeatOne: false };
}

async function renderRealEngine(props?: AudioControllerProps) {
  const engineFactory = (args: { callbacks: NonNullable<ConstructorParameters<typeof WebAudioEngine>[0]>['callbacks']; initialVolume: number }) => {
    const engine = new WebAudioEngine({
      context: currentCtx as unknown as AudioContextLike,
      fetchBytes: async (url, signal) => {
        fetchUrls.push(url);
        const id = extractSongIdFromStreamUrl(url);
        if (customFetch) return customFetch(id, signal);
        const ab = new ArrayBuffer(32);
        byteMap.set(ab, id);
        return ab;
      },
      decodeAudio: async (bytes) => {
        const id = byteMap.get(bytes)!;
        if (decodeRejects.has(id)) throw new DOMException('undecodable codec', 'EncodingError');
        const buf = buffersBySong[id] ?? fakeAudioBuffer(10);
        return buf;
      },
      buildStreamUrl: (id, opts) => importedStreamUrl(id, opts),
      getNextTarget: getLiveNextTarget,
      callbacks: args.callbacks,
      initialVolume: args.initialVolume,
    });
    lastEngine = engine;
    return engine;
  };

  const view = render(<AudioController {...props} engineFactory={engineFactory} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  return { ...view, audio: view.container.querySelector('audio') as HTMLAudioElement };
}

import { streamUrl as importedStreamUrl } from '../../lib/streamUrl.js';

async function startQueue(songs: PlayerSong[], opts: { index?: number; shuffle?: boolean; repeat?: 'off' | 'all' | 'one'; shuffledIndices?: number[] } = {}) {
  const idx = opts.index ?? 0;
  act(() => {
    usePlayer.getState().playQueue(songs, idx, opts.shuffle);
    usePlayer.setState({
      queueIndex: idx,
      currentSong: songs[idx],
      repeat: opts.repeat ?? 'off',
      shuffledIndices: opts.shuffledIndices ?? (opts.shuffle ? [idx, ...songs.map((_, i) => i).filter((i) => i !== idx)] : []),
    });
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

function nowPlayingBeacons(): Array<[string, unknown]> {
  return apiMock.mock.calls.filter(([p]) => String(p).startsWith('/me/now-playing')) as Array<[string, unknown]>;
}

describe('sample-exact Web Audio gapless integration (real engine + real store)', () => {
  it('fetches initial and next bytes via preload=1 (never non-preload stream or <audio> src), pre-schedules exact start, posts beacons once per audible track', async () => {
    buffersBySong = { a: fakeAudioBuffer(10), b: fakeAudioBuffer(8) };
    await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('a', 10), song('b', 8)]);

    // Initial fetch used preload=1 only; <audio> element untouched.
    expect(fetchUrls.length).toBe(2);
    for (const u of fetchUrls) {
      const parsed = new URL(u, 'http://localhost');
      expect(parsed.searchParams.get('preload')).toBe('1');
      expect(parsed.searchParams.get('transcodeFallback')).toBe('0');
      expect(parsed.searchParams.get('c')).toBeTruthy();
      expect(parsed.searchParams.get('replayGain')).toBeNull();
    }
    expect(usePlayer.getState().currentSong?.id).toBe('a');
    expect(nowPlayingBeacons()).toHaveLength(1);
    expect(nowPlayingBeacons()[0][1]).toMatchObject({ body: JSON.stringify({ songId: 'a' }) });
    expect(currentCtx.sources).toHaveLength(2); // current a + pre-scheduled b

    const bSource = currentCtx.sources[1];
    expect(bSource.buffer).toBe(buffersBySong.b);
    // Exact arithmetic equality: startCtxTime(0) + (10 - 0) = 10.
    expect(bSource.startCalls[0].when).toBe(10);
    expect(bSource.startCalls[0].offset).toBe(0);
    expect(bSource.startCalls[0].when!).toBeGreaterThan(currentCtx.currentTime);

    // While track 1 plays and track 2 is prefetched, now-playing still only has track 1.
    expect(nowPlayingBeacons()).toHaveLength(1);
    expect(mediaMetadataInits.at(-1)).toMatchObject({ title: 'Song a' });

    // Cross the boundary on the audio clock and let bookkeeping run.
    currentCtx.currentTime = 10.25;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10500);
    });

    const st = usePlayer.getState();
    expect(st.currentSong?.id).toBe('b');
    expect(st.queueIndex).toBe(1);
    expect(st.status).toBe('playing');
    expect(st.duration).toBe(8);
    expect(lastEngine!.getPosition()).toBeCloseTo(0.25, 9);
    expect(currentCtx.sources).toHaveLength(2); // promoted pre-scheduled source, not a fresh late load
    expect(audioHasNoSrc());

    // Beacon for b exactly once, and outgoing a scrobbled once at 100%.
    const beaconsB = nowPlayingBeacons().filter(([, init]) =>
      JSON.parse(String((init as RequestInit).body)).songId === 'b');
    expect(beaconsB).toHaveLength(1);
    expect(nowPlayingBeacons()).toHaveLength(2);
    expect(mediaMetadataInits.at(-1)).toMatchObject({ title: 'Song b' });

    const scrobblesA = apiMock.mock.calls.filter(([p]) => p === '/songs/a/scrobble');
    expect(scrobblesA).toHaveLength(1);
    expect(String((scrobblesA[0][1] as RequestInit).body)).toContain('"completion":100');
  });

  function audioHasNoSrc() {
    expect(document.querySelector('audio')?.getAttribute('src')).toBeNull();
  }

  it('share-link sessions use share preload URLs and never post /me/now-playing on engine handoff', async () => {
    window.history.replaceState(null, '', '/?shareToken=guest-token-1');
    buffersBySong = { a: fakeAudioBuffer(6), b: fakeAudioBuffer(6) };
    await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('a', 6), song('b', 6)]);

    const bFetch = fetchUrls.find((u) => u.includes('id=b') || u.includes('/b?'))!;
    const parsed = new URL(bFetch, 'http://localhost');
    expect(parsed.pathname).toBe('/api/stream/b');
    expect(parsed.searchParams.get('share')).toBe('guest-token-1');
    expect(parsed.searchParams.get('preload')).toBe('1');

    currentCtx.currentTime = 6.1;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6500);
    });
    expect(usePlayer.getState().currentSong?.id).toBe('b');
    expect(nowPlayingBeacons()).toHaveLength(0);
  });



  it('verifies shuffle + repeat-all pre-scheduled song equals store next() landing on multiple hops', async () => {
    const songs = [song('s0', 5), song('s1', 5), song('s2', 5), song('s3', 5)];
    buffersBySong = { s0: fakeAudioBuffer(5), s1: fakeAudioBuffer(5), s2: fakeAudioBuffer(5), s3: fakeAudioBuffer(5) };
    await renderRealEngine({ userId: 'user-1' });
    await startQueue(songs, { index: 1, shuffle: true, repeat: 'all', shuffledIndices: [3, 1, 2, 0] });

    for (let hop = 0; hop < 4; hop += 1) {
      const scheduled = lastEngine!.getScheduledNextInfo();
      const expectedNext = getNextSong(usePlayer.getState());
      expect(scheduled?.songId).toBe(expectedNext?.id);

      const end = lastEngine!.getCurrentEndCtxTime()!;
      currentCtx.currentTime = end + 0.1;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1500);
      });

      expect(usePlayer.getState().currentSong?.id).toBe(expectedNext?.id);
      expect(lastEngine!.getActiveSongId()).toBe(expectedNext?.id);
    }
  });

  it('linear repeat: all wraps from last track to queue[0] sample-exactly without loadAndPlay refetch', async () => {
    buffersBySong = { a: fakeAudioBuffer(4), b: fakeAudioBuffer(4) };
    await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('a', 4), song('b', 4)], { index: 1, repeat: 'all' });

    const fetchCountBeforeLoop = fetchUrls.length;
    expect(lastEngine!.getScheduledNextInfo()).toMatchObject({ songId: 'a', startCtxTime: 4 });

    currentCtx.currentTime = 4.2;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });
    expect(usePlayer.getState().currentSong?.id).toBe('a');
    expect(usePlayer.getState().queueIndex).toBe(0);
    expect(lastEngine!.getPosition()).toBeCloseTo(0.2, 9);
    // 'a' bytes reused from LRU cache (no second fetch of a's URL).
    expect(fetchUrls.filter((u) => extractSongIdFromStreamUrl(u) === 'a')).toHaveLength(1);
    expect(fetchCountBeforeLoop).toBeGreaterThanOrEqual(2);
  });

  it('repeat: one loops sample-exactly from cached buffer, re-arms scrobble each loop without playSession bump', async () => {
    buffersBySong = { a: fakeAudioBuffer(10) };
    await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('a', 10)], { repeat: 'one' });

    expect(fetchUrls).toHaveLength(1);
    expect(lastEngine!.getScheduledNextInfo()?.startCtxTime).toBe(10);
    const playSessionStart = usePlayer.getState().playSession;

    // Reach >50% (6s) of loop 1 -> scrobbles once.
    currentCtx.currentTime = 6;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6100);
    });
    const scrobblesLoop1 = apiMock.mock.calls.filter(([p]) => p === '/songs/a/scrobble');
    expect(scrobblesLoop1).toHaveLength(1);

    // Cross loop boundary -> store stays on a playing, loop 3 pre-scheduled from same buffer.
    currentCtx.currentTime = 10.05;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100); // crosses loop 2 at clock 20 too if clock moved; keep clock 14.15? no clock only manual
    });
    expect(usePlayer.getState().currentSong?.id).toBe('a');
    expect(usePlayer.getState().status).toBe('playing');
    expect(usePlayer.getState().playSession).toBe(playSessionStart);

    // Reset clock cleanly to 6s into loop 2 (startCtxTime of loop2 voice is 10).
    currentCtx.currentTime = 16; // 6s into loop 2 (which started at ctx 10)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    const scrobblesTotal = apiMock.mock.calls.filter(([p]) => p === '/songs/a/scrobble');
    expect(scrobblesTotal).toHaveLength(2); // second loop scrobbled again
    expect(fetchUrls).toHaveLength(1); // never re-fetched bytes
  });

  it('next decode failure: current keeps playing with zero retry storm, then boundary switches to progressive non-preload <audio> and continues chain', async () => {
    buffersBySong = { a: fakeAudioBuffer(5), wma: fakeAudioBuffer(6), c: fakeAudioBuffer(6) };
    decodeRejects.add('wma');
    await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('a', 5), song('wma', 6), song('c', 6)]);

    await act(async () => {
      currentCtx.currentTime = 2;
      await vi.advanceTimersByTimeAsync(2000); // 10 position ticks — must not retry wma decode
    });

    const wmaPreloadFetches = fetchUrls.filter((u) => extractSongIdFromStreamUrl(u) === 'wma');
    expect(wmaPreloadFetches).toHaveLength(1);
    expect(lastEngine!.isPlaying()).toBe(true);
    expect(usePlayer.getState().currentSong?.id).toBe('a');

    const aScrobblesBefore = apiMock.mock.calls.filter(([p]) => p === '/songs/a/scrobble').length;
    expect(aScrobblesBefore).toBe(0);

    // Boundary crossed: next cannot play via Web Audio -> progressive <audio> takes over.
    currentCtx.currentTime = 5.05;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });

    expect(usePlayer.getState().currentSong?.id).toBe('wma');
    const audio = document.querySelector('audio')!;
    const fallbackUrl = new URL(audio.getAttribute('src')!, 'http://localhost');
    expect(fallbackUrl.searchParams.get('id')).toBe('wma');
    expect(fallbackUrl.searchParams.get('preload')).toBeNull();
    expect(fallbackUrl.searchParams.get('c')).toBeTruthy();
    expect(nowPlayingBeacons().filter(([, o]) =>
      JSON.parse(String((o as RequestInit).body)).songId === 'wma')).toHaveLength(0);
    expect(apiMock.mock.calls.filter(([p]) => p === '/songs/a/scrobble')).toHaveLength(1);

    // Progressive chain: fallback <audio> ended advances to c on <audio> without dead-stopping.
    act(() => {
      fireEvent.playing(audio);
    });
    expect(usePlayer.getState().status).toBe('playing');
    act(() => {
      fireEvent.ended(audio);
    });
    expect(usePlayer.getState().currentSong?.id).toBe('c');
    const cUrl = new URL(audio.getAttribute('src')!, 'http://localhost');
    expect(cUrl.searchParams.get('id')).toBe('c');
    expect(cUrl.searchParams.get('preload')).toBeNull();
    audioHasNoReloadBackToEngine();
  });

  function audioHasNoReloadBackToEngine() {
    expect(lastEngine!.getActiveSongId()).not.toBe('c');
  }

  it('manual skip cancels/ignores in-flight prefetch of stale next track; seek reschedules exact boundary and restarts voice from RAM', async () => {
    buffersBySong = { a: fakeAudioBuffer(10), b: fakeAudioBuffer(10), c: fakeAudioBuffer(10) };
    const slowB = deferred<ArrayBuffer>();
    let bSignal: AbortSignal | null = null;
    customFetch = async (id, signal) => {
      if (id === 'b') {
        bSignal = signal;
        return slowB.promise;
      }
      const ab = new ArrayBuffer(16);
      byteMap.set(ab, id);
      return ab;
    };

    await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('a', 10), song('b', 10), song('c', 10)]);
    expect(bSignal).not.toBeNull();

    // Manual skip to c via playAtIndex (bumps playSession) while b fetch pending.
    act(() => {
      usePlayer.getState().playAtIndex(2);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(bSignal!.aborted).toBe(true);
    expect(usePlayer.getState().currentSong?.id).toBe('c');

    // Even if b ignores abort and resolves late, b is never scheduled or played.
    const abB = new ArrayBuffer(12);
    byteMap.set(abB, 'b');
    const sourcesBeforeLate = currentCtx.sources.length;
    slowB.resolve(abB);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    for (let i = sourcesBeforeLate; i < currentCtx.sources.length; i += 1) {
      expect(currentCtx.sources[i].buffer).not.toBe(buffersBySong.b);
    }

    // Seek on track c: fresh source at exact offset from RAM, no new c fetch.
    const cFetchCount = fetchUrls.filter((u) => extractSongIdFromStreamUrl(u) === 'c').length;
    act(() => {
      usePlayer.getState().seek(3.5);
    });
    expect(lastEngine!.getPosition()).toBeCloseTo(3.5, 9);
    expect(fetchUrls.filter((u) => extractSongIdFromStreamUrl(u) === 'c')).toHaveLength(cFetchCount);
  });

  it('queue end with repeat off scrobbles 100% once and transitions store to idle', async () => {
    buffersBySong = { solo: fakeAudioBuffer(4) };
    await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('solo', 4)]);

    currentCtx.currentTime = 4.05;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });

    expect(usePlayer.getState().status).toBe('idle');
    expect(usePlayer.getState().currentSong?.id).toBe('solo');
    expect(apiMock.mock.calls.filter(([p]) => p === '/songs/solo/scrobble')).toHaveLength(1);

    // Pressing play from idle restarts cached track from 0 without refetching bytes.
    act(() => {
      usePlayer.getState().play();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(usePlayer.getState().status).toBe('playing');
    expect(fetchUrls).toHaveLength(1);
  });

  it('stale <audio> events from fallback element are ignored while Web Audio engine owns playback', async () => {
    buffersBySong = { a: fakeAudioBuffer(10) };
    const { audio } = await renderRealEngine({ userId: 'user-1' });
    await startQueue([song('a', 10)]);
    const srcBefore = audio.getAttribute('src');

    act(() => {
      fireEvent.timeUpdate(audio);
      fireEvent.waiting(audio);
      fireEvent.loadedMetadata(audio);
      fireEvent.error(audio);
      fireEvent.ended(audio);
    });

    expect(usePlayer.getState().currentSong?.id).toBe('a');
    expect(usePlayer.getState().status).toBe('playing');
    expect(audio.getAttribute('src')).toBe(srcBefore);
  });
});
