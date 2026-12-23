import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { AudioController, type AudioEngineFactory } from './AudioController.js';
import { WebAudioEngine, type AudioBufferLike, type AudioContextLike } from './webAudioEngine.js';
import { usePlayer, resetPlayer, type PlayerSong } from '../../stores/playerStore.js';
import { api } from '../../lib/api.js';
import type { WirePlayQueueState } from './continuity.js';

vi.mock('../../lib/api.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children, api: vi.fn() }));
vi.mock('../../contexts/NotificationContext.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children,

  useNotification: () => ({ notify: vi.fn() }),
}));
vi.mock('../../hooks/useAutoDj.js', () => ({ useAutoDj: vi.fn() }));

const apiMock = vi.mocked(api);

interface FakeSrc {
  startCalls: Array<{ when?: number; offset?: number }>;
  stopCalls: number;
  start(when?: number, offset?: number): void;
  stop(): void;
  connect(): void;
  disconnect(): void;
  onended: (() => void) | null;
  buffer: AudioBufferLike | null;
}

let ctx: {
  currentTime: number;
  state: string;
  sampleRate: number;
  destination: object;
  sources: FakeSrc[];
  gains: Array<{ gain: { value: number }; connect: () => void; disconnect: () => void }>;
  resume: () => Promise<void>;
  createGain(): unknown;
  createBufferSource(): FakeSrc;
};

let serverState: WirePlayQueueState;
let bookmarks: Array<{ songId: string; position: number }>;
let bookmarksGetGate: Promise<void> | null = null;
let lastEngine: WebAudioEngine | null = null;

function makeFakeCtx() {
  const sources: FakeSrc[] = [];
  const gains: Array<{ gain: { value: number }; connect: () => void; disconnect: () => void }> = [];
  const c = {
    currentTime: 0,
    state: 'running',
    sampleRate: 48000,
    destination: {},
    sources,
    gains,
    resume: async () => {},
    createGain() {
      const g = { gain: { value: 1 }, connect() {}, disconnect() {} };
      gains.push(g);
      return g;
    },
    createBufferSource(): FakeSrc {
      const s: FakeSrc = {
        startCalls: [],
        stopCalls: 0,
        onended: null,
        buffer: null,
        start(when?: number, offset?: number) { this.startCalls.push({ when, offset }); },
        stop() { this.stopCalls += 1; },
        connect() {},
        disconnect() {},
      };
      sources.push(s);
      return s;
    },
  };
  return c;
}

function song(id: string, duration = 200): PlayerSong {
  return { id, title: `Song ${id}`, duration } as PlayerSong;
}

function serverQueue(ids: string[], currentId: string | null, positionMs: number, updatedAt: string | null): WirePlayQueueState {
  return {
    queue: { songIds: ids, currentSongId: currentId, positionMs, updatedAt },
    songs: ids.map((id) => song(id)),
  };
}

function bookmarkPuts() {
  return apiMock.mock.calls.filter(([p, o]) => typeof p === 'string' && p.endsWith('/bookmark') && o?.method === 'PUT');
}

function bookmarkPositions(): number[] {
  return bookmarkPuts().map(([, o]) => JSON.parse(String(o?.body)).position);
}

async function settle(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    if (ms > 0) await vi.advanceTimersByTimeAsync(ms);
  });
}

async function renderEngineController(userId?: string) {
  const factory: AudioEngineFactory = (args) => {
    const engine = new WebAudioEngine({
      context: ctx as unknown as AudioContextLike,
      fetchBytes: async () => new ArrayBuffer(16),
      decodeAudio: async () => ({ length: 200 * 48000, duration: 200, numberOfChannels: 2 }),
      callbacks: args.callbacks,
      initialVolume: args.initialVolume,
      getNextTarget: () => {
        const s = usePlayer.getState();
        return { songId: s.repeat === 'one' ? null : null, repeatOne: false };
      },
    });
    lastEngine = engine;
    return engine;
  };
  const view = render(<AudioController userId={userId} engineFactory={factory} />);
  await settle();
  return view;
}

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined) as unknown as () => Promise<void>;
  window.HTMLMediaElement.prototype.pause = vi.fn() as unknown as () => void;
  window.HTMLMediaElement.prototype.load = vi.fn() as unknown as () => void;
  Object.defineProperty(navigator, 'mediaSession', {
    value: { setActionHandler: vi.fn(), setPositionState: vi.fn() },
    configurable: true,
  });
});

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  resetPlayer();
  ctx = makeFakeCtx();
  lastEngine = null;
  serverState = { queue: { songIds: [], currentSongId: null, positionMs: 0, updatedAt: null }, songs: [] };
  bookmarks = [];
  bookmarksGetGate = null;
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET';
    if (path === '/me/play-queue' && method === 'GET') return structuredClone(serverState) as never;
    if (path === '/me/play-queue' && method === 'PUT') {
      return { queue: { ...serverState.queue, updatedAt: '2026-12-23T10:00:01.000Z' }, songs: serverState.songs } as never;
    }
    if (path === '/bookmarks' && method === 'GET') {
      if (bookmarksGetGate) await bookmarksGetGate;
      return { bookmarks } as never;
    }
    if (path === '/me/now-playing' || method === 'POST' || method === 'PUT') return { ok: true } as never;
    return { ok: true } as never;
  });
  (window as unknown as Record<string, unknown>).AudioContext = class {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (window as unknown as Record<string, unknown>).AudioContext;
});

describe('Web Audio continuity bridge (Slice 2 rules on engine clock)', () => {
  it('cross-device server queue adoption stays paused and resumes at saved positionMs without starting a voice at 0s', async () => {
    serverState = serverQueue(['s1', 's2'], 's2', 45000, '2026-12-23T09:00:00.000Z');
    await renderEngineController('user-1');

    // Track 's2' was adopted paused and buffer loaded, but no source started at 0.
    const st = usePlayer.getState();
    expect(st.currentSong?.id).toBe('s2');
    expect(st.status).toBe('paused');
    expect(st.currentTime).toBe(45);
    expect(lastEngine!.getPosition()).toBe(45);
    const startedSources = ctx.sources.filter((s) => s.startCalls.length > 0);
    expect(startedSources).toHaveLength(0); // zero audible blip before user presses play

    // User presses play -> first audible voice starts directly at offset 45s.
    act(() => {
      usePlayer.getState().play();
    });
    await settle();
    const playingSources = ctx.sources.filter((s) => s.startCalls.length > 0);
    expect(playingSources).toHaveLength(1);
    expect(playingSources[0].startCalls).toEqual([{ when: 0, offset: 45 }]);
  });

  it('bookmark fallback restore on autoplay track starts the FIRST voice directly at restored offset (no 0s blip)', async () => {
    usePlayer.setState({ queue: [song('loc1'), song('loc2')], queueIndex: 0, currentSong: song('loc1'), status: 'idle' });
    bookmarks = [{ songId: 'loc1', position: 32000 }];
    await renderEngineController('user-1');

    // Status idle autoplays engine load; pending bookmark seek applied during onBufferReady before first start.
    expect(lastEngine!.getPosition()).toBeCloseTo(32, 9);
    const started = ctx.sources.filter((s) => s.startCalls.length > 0);
    expect(started).toHaveLength(1);
    expect(started[0].startCalls).toEqual([{ when: 0, offset: 32 }]);
  });

  it('user seek before bookmark restore wins over delayed bookmark fetch', async () => {
    usePlayer.setState({ queue: [song('loc1')], queueIndex: 0, currentSong: song('loc1'), status: 'idle' });
    bookmarks = [{ songId: 'loc1', position: 32000 }];
    let releaseBookmarks!: () => void;
    bookmarksGetGate = new Promise<void>((r) => { releaseBookmarks = r; });

    await renderEngineController('user-1');
    // Engine already started at 0 (or pending restore); user seeks to 80 explicitly.
    act(() => {
      usePlayer.getState().seek(80);
    });
    releaseBookmarks();
    await settle(50);

    expect(usePlayer.getState().currentTime).toBe(80);
    expect(lastEngine!.getPosition()).toBeCloseTo(80, 6);
  });

  it('engine position ticks drive throttled bookmark saves and pause flushes latest position', async () => {
    await renderEngineController('user-1');
    act(() => {
      usePlayer.getState().playQueue([song('a', 300)], 0);
    });
    await settle();

    ctx.currentTime = 2;
    await settle(200);
    expect(bookmarkPositions()).toEqual([2000]);

    // Advance engine clock 20s and let 200ms engine tick emit position 22s.
    ctx.currentTime = 22;
    await settle(14000); // pass 12s + >=5s throttle window (13s elapsed)
    ctx.currentTime = 22; // position 22 on 200ms tick
    await settle(200);
    expect(bookmarkPositions()).toEqual([2000, 22000]);

    // Move 3s further inside throttle window so tick does not write but pause flushes keepalive.
    ctx.currentTime = 25;
    await settle(200);
    expect(bookmarkPositions().at(-1)).toBe(22000);

    act(() => {
      usePlayer.getState().pause();
    });
    expect(bookmarkPositions().at(-1)).toBe(25000);
    expect(bookmarkPuts().at(-1)?.[1]).toMatchObject({ keepalive: true, method: 'PUT' });
  });

  it('guest (no userId) and share-token sessions never sync bookmarks or play-queue on engine path', async () => {
    const guest = await renderEngineController(undefined);
    act(() => {
      usePlayer.getState().playQueue([song('g', 300)], 0);
    });
    await settle(5000);
    act(() => usePlayer.getState().pause());
    expect(apiMock.mock.calls.some(([p]) => String(p).includes('bookmark') || String(p).includes('play-queue'))).toBe(false);
    guest.unmount();

    window.history.replaceState(null, '', '/?shareToken=abc');
    await renderEngineController('user-1');
    act(() => {
      usePlayer.getState().playQueue([song('s', 300)], 0);
    });
    await settle(5000);
    act(() => usePlayer.getState().pause());
    expect(apiMock.mock.calls.some(([p]) => String(p).includes('bookmark') || String(p).includes('play-queue'))).toBe(false);
  });
});
