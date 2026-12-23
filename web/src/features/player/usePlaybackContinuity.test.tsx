import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { AudioController } from './AudioController.js';
import { usePlayer, resetPlayer, type PlayerSong } from '../../stores/playerStore.js';
import { api } from '../../lib/api.js';
import type { WirePlayQueueState } from './continuity.js';

vi.mock('../../lib/api.js', () => ({
  api: vi.fn(),
}));

vi.mock('../../contexts/NotificationContext.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children,

  useNotification: () => ({ notify: vi.fn() }),
}));

vi.mock('../../hooks/useAutoDj.js', () => ({
  useAutoDj: vi.fn(),
}));

const apiMock = vi.mocked(api);
const playMock = vi.fn<() => Promise<void>>();
const pauseMock = vi.fn();
const loadMock = vi.fn();

let serverState: WirePlayQueueState;
let bookmarks: Array<{ songId: string; position: number }>;
let serverWriteCounter = 0;
let queuePutResponder: ((body: Record<string, unknown>) => Promise<unknown>) | null = null;
let meGetHandlers: Array<() => Promise<WirePlayQueueState>> = [];

function isoAt(msOffset: number): string {
  return new Date(Date.UTC(2026, 11, 23, 10, 0, 0, 0) + msOffset).toISOString();
}

function song(id: string, duration = 200): PlayerSong {
  return { id, title: `Song ${id}`, duration } as PlayerSong;
}

function serverQueue(ids: string[], currentId: string | null, positionMs: number, updatedAt: string | null): WirePlayQueueState {
  const list = ids.map((id) => song(id));
  return { queue: { songIds: ids, currentSongId: currentId, positionMs, updatedAt }, songs: list };
}

function meGetCalls() {
  return apiMock.mock.calls.filter(([p, o]) => p === '/me/play-queue' && !o?.method);
}

function queuePuts() {
  return apiMock.mock.calls.filter(([p, o]) => p === '/me/play-queue' && o?.method === 'PUT');
}

function bookmarkPuts() {
  return apiMock.mock.calls.filter(([p, o]) => typeof p === 'string' && p.endsWith('/bookmark') && o?.method === 'PUT');
}

function bookmarkPositions() {
  return bookmarkPuts().map(([, o]) => JSON.parse(String(o?.body)).position);
}

async function settle(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    if (ms > 0) await vi.advanceTimersByTimeAsync(ms);
  });
}

function renderAudio(userId?: string) {
  return render(<AudioController userId={userId} />);
}

beforeAll(() => {
  window.HTMLMediaElement.prototype.play = playMock as unknown as () => Promise<void>;
  window.HTMLMediaElement.prototype.pause = pauseMock as () => void;
  window.HTMLMediaElement.prototype.load = loadMock as () => void;
  Object.defineProperty(window.HTMLMediaElement.prototype, 'canPlayType', { value: () => 'maybe' });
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
    value: { setActionHandler: vi.fn(), setPositionState: vi.fn() },
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  resetPlayer();
  apiMock.mockReset();
  playMock.mockReset().mockResolvedValue(undefined);
  pauseMock.mockClear();
  loadMock.mockClear();
  serverState = serverQueue([], null, 0, null);
  bookmarks = [];
  serverWriteCounter = 0;
  queuePutResponder = null;
  meGetHandlers = [];

  apiMock.mockImplementation(async (path: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET';
    if (path === '/me/play-queue' && method === 'GET') {
      const next = meGetHandlers.shift();
      if (next) return next() as never;
      return structuredClone(serverState) as never;
    }
    if (path === '/me/play-queue' && method === 'PUT') {
      const body = JSON.parse(String(options?.body)) as Record<string, unknown>;
      if (queuePutResponder) return queuePutResponder(body) as never;
      serverWriteCounter += 1;
      serverState = {
        queue: {
          songIds: body.songIds as string[],
          currentSongId: (body.currentSongId as string | null) ?? null,
          positionMs: body.positionMs as number,
          updatedAt: isoAt(serverWriteCounter * 1000),
        },
        songs: (body.songIds as string[]).map((id) => song(id)),
      };
      return structuredClone(serverState) as never;
    }
    if (path === '/bookmarks' && method === 'GET') {
      return { bookmarks } as never;
    }
    return { ok: true } as never;
  });
});

describe('bookmark position save (ms) and lifecycle flush', () => {
  it('throttles writes while playing (~12s + >=5s) and flushes on pause with ms position', async () => {
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    Object.defineProperty(audio, "duration", { value: 300, configurable: true });
    await settle();

    act(() => {
      usePlayer.getState().playQueue([song('a', 300)], 0);
    });
    fireEvent.playing(audio);
    expect(usePlayer.getState().status).toBe('playing');
    audio.currentTime = 2;
    fireEvent.timeUpdate(audio);
    expect(bookmarkPositions()).toEqual([2000]);

    // Extra timeupdates inside throttle window never spam writes.
    audio.currentTime = 3;
    fireEvent.timeUpdate(audio);
    await settle(5000);
    audio.currentTime = 5;
    fireEvent.timeUpdate(audio);
    expect(bookmarkPositions()).toEqual([2000]);

    // 13s elapsed and >=5s moved -> second write.
    await settle(8000);
    audio.currentTime = 9;
    fireEvent.timeUpdate(audio);
    expect(bookmarkPositions()).toEqual([2000, 9000]);

    // Pause flushes current position (12s = 12000ms) with keepalive.
    audio.currentTime = 12;
    fireEvent.timeUpdate(audio);
    act(() => usePlayer.getState().pause());
    expect(bookmarkPositions()).toEqual([2000, 9000, 12000]);
    const lastBookmarkCall = bookmarkPuts().at(-1)!;
    expect(lastBookmarkCall[1]).toMatchObject({ keepalive: true, method: 'PUT' });

    // Position bookmarking never scrobbles or records plays (all positions < 50%).
    const scrobbleCalls = apiMock.mock.calls.filter(([p]) => String(p).endsWith('/scrobble'));
    expect(scrobbleCalls).toHaveLength(0);
  });

  it('flushes a seek+immediate-pause in one frame with the just-seeked position (not stale element time)', async () => {
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    Object.defineProperty(audio, 'duration', { value: 300, configurable: true });
    await settle();
    act(() => usePlayer.getState().playQueue([song('a', 300)], 0));
    fireEvent.playing(audio);
    audio.currentTime = 70;
    fireEvent.timeUpdate(audio);
    expect(bookmarkPositions()).toEqual([70000]);

    // Seek and pause in the same synchronous commit: React's [currentTime]
    // effect has NOT synced audio.currentTime yet when pause flushes.
    act(() => {
      usePlayer.getState().seek(25);
      usePlayer.getState().pause();
    });
    expect(bookmarkPositions().at(-1)).toBe(25000);
  });

  it('flushes on track change, visibilitychange hidden, and pagehide', async () => {
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    Object.defineProperty(audio, "duration", { value: 400, configurable: true });
    await settle();
    act(() => usePlayer.getState().playQueue([song('a', 400), song('b', 400)], 0));

    audio.currentTime = 20;
    fireEvent.timeUpdate(audio);
    // Track change flushes outgoing song's position (not onto new song).
    act(() => usePlayer.getState().next());
    expect(bookmarkPositions()).toContain(20000);
    expect(bookmarkPuts().some(([p]) => p === '/songs/a/bookmark')).toBe(true);

    // Move on track b and hide tab -> flush.
    audio.currentTime = 30;
    fireEvent.timeUpdate(audio);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    fireEvent(document, new Event('visibilitychange'));
    expect(bookmarkPuts().at(-1)?.[0]).toBe('/songs/b/bookmark');
    expect(bookmarkPositions().at(-1)).toBe(30000);

    // Move again and pagehide -> flush with keepalive.
    audio.currentTime = 40;
    fireEvent.timeUpdate(audio);
    fireEvent(window, new Event('pagehide'));
    expect(bookmarkPositions().at(-1)).toBe(40000);
  });

  it('never writes bookmarks or queues for guest/no-session playback or share-token URLs', async () => {
    const guest = renderAudio(undefined);
    const [gAudio] = Array.from(guest.container.querySelectorAll('audio'));
    act(() => usePlayer.getState().playQueue([song('g', 300)], 0));
    gAudio.currentTime = 20;
    fireEvent.timeUpdate(gAudio);
    act(() => usePlayer.getState().pause());
    fireEvent(window, new Event('pagehide'));
    expect(bookmarkPuts()).toHaveLength(0);
    expect(queuePuts()).toHaveLength(0);
    expect(meGetCalls()).toHaveLength(0);
    cleanup();

    window.history.replaceState(null, '', '/?shareToken=abc');
    const shared = renderAudio('user-1');
    const [sAudio] = Array.from(shared.container.querySelectorAll('audio'));
    await settle();
    act(() => usePlayer.getState().playQueue([song('s', 300)], 0));
    sAudio.currentTime = 20;
    fireEvent.timeUpdate(sAudio);
    act(() => usePlayer.getState().pause());
    expect(bookmarkPuts()).toHaveLength(0);
    expect(queuePuts()).toHaveLength(0);
  });
});

describe('restore-once and user-seek-wins rules', () => {
  it('restores position from server play queue on loadedmetadata while staying paused, only once', async () => {
    serverState = serverQueue(['s1', 's2'], 's2', 45000, '2026-12-23T09:00:00.000Z');
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    Object.defineProperty(audio, "duration", { value: 200, configurable: true });
    await settle();

    const state = usePlayer.getState();
    expect(state.queue.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(state.currentSong?.id).toBe('s2');
    expect(state.queueIndex).toBe(1);
    expect(state.status).toBe('paused');

    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(45);
    expect(usePlayer.getState().currentTime).toBe(45);

    // Normal playback progress afterwards is never overwritten back to 45s.
    audio.currentTime = 48;
    fireEvent.timeUpdate(audio);
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(48);
  });

  it('restores from bookmark (ms fallback) when server queue is empty and local queue rehydrated', async () => {
    usePlayer.setState({ queue: [song('loc1'), song('loc2')], queueIndex: 0, currentSong: song('loc1'), status: 'idle' });
    bookmarks = [{ songId: 'loc1', position: 32000 }];
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    Object.defineProperty(audio, "duration", { value: 200, configurable: true });
    await settle();

    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(32);
    // Empty server queue learned local queue in the background.
    expect(queuePuts().length).toBeGreaterThanOrEqual(1);
  });

  it('cancels pending restore when user seeks manually before loadedmetadata', async () => {
    usePlayer.setState({ queue: [song('loc1')], queueIndex: 0, currentSong: song('loc1'), status: 'idle' });
    bookmarks = [{ songId: 'loc1', position: 32000 }];
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    await settle();
    // Bookmark fetch resolved into pendingSeekRef, but metadata has NOT loaded.
    expect(audio.currentTime).toBe(0);

    act(() => usePlayer.getState().seek(80));
    expect(audio.currentTime).toBe(80);

    Object.defineProperty(audio, "duration", { value: 200, configurable: true });
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(80);
  });

  it('does not apply a pending restore to a different track after user skips', async () => {
    usePlayer.setState({
      queue: [song('loc1'), song('loc2')],
      queueIndex: 0,
      currentSong: song('loc1'),
      status: 'idle',
    });
    bookmarks = [{ songId: 'loc1', position: 32000 }];
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    await settle();

    act(() => usePlayer.getState().next());
    Object.defineProperty(audio, "duration", { value: 200, configurable: true });
    fireEvent.loadedMetadata(audio);
    expect(usePlayer.getState().currentSong?.id).toBe('loc2');
    expect(audio.currentTime).toBe(0);
  });

  it('skips restoring a near-end bookmark position so tracks do not loop at their tail', async () => {
    usePlayer.setState({ queue: [song('loc1')], queueIndex: 0, currentSong: song('loc1'), status: 'idle' });
    bookmarks = [{ songId: 'loc1', position: 198000 }]; // 198s on a 200s track (< 3s margin)
    const { container } = renderAudio('user-1');
    const [audio] = Array.from(container.querySelectorAll('audio'));
    Object.defineProperty(audio, "duration", { value: 200, configurable: true });
    await settle();
    fireEvent.loadedMetadata(audio);
    expect(audio.currentTime).toBe(0);
  });
});

describe('cross-device play-queue sync', () => {
  it('pushes local queue debounced on queue change and chains server updatedAt as baseUpdatedAt', async () => {
    serverState = serverQueue(['remote1'], 'remote1', 10000, '2026-12-23T09:00:00.000Z');
    renderAudio('user-1');
    await settle();
    // Server newer than last-synced (none) adopted.
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['remote1']);
    expect(queuePuts()).toHaveLength(0);

    act(() => usePlayer.getState().playQueue([song('x'), song('y')], 1));
    // Debounce ~2s: no immediate push.
    expect(queuePuts()).toHaveLength(0);
    await settle(2000);
    expect(queuePuts()).toHaveLength(1);
    const firstBody = JSON.parse(String(queuePuts()[0][1]?.body));
    expect(firstBody.songIds).toEqual(['x', 'y']);
    expect(firstBody.currentSongId).toBe('y');
    expect(firstBody.baseUpdatedAt).toBe('2026-12-23T09:00:00.000Z');

    // Second local change chains updatedAt returned by the first PUT.
    const serverAfterFirst = serverState.queue.updatedAt;
    act(() => usePlayer.getState().addToQueue([song('z')]));
    await settle(2000);
    expect(queuePuts()).toHaveLength(2);
    expect(JSON.parse(String(queuePuts()[1][1]?.body)).baseUpdatedAt).toBe(serverAfterFirst);
  });

  it('on 409 adopts fresh base timestamp and backs off without a retry loop until next local queue action', async () => {
    serverState = serverQueue(['srv0'], 'srv0', 1000, '2026-12-23T10:00:00.000Z');
    renderAudio('user-1');
    await settle();
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['srv0']);

    let conflictedOnce = false;
    queuePutResponder = async (body) => {
      if (!conflictedOnce) {
        conflictedOnce = true;
        throw {
          status: 409,
          body: {
            error: 'Play queue modified on another device',
            queue: { songIds: ['otherDevice'], currentSongId: 'otherDevice', positionMs: 9000, updatedAt: '2026-12-23T11:00:00.000Z' },
            songs: [song('otherDevice')],
          },
        };
      }
      serverWriteCounter += 10;
      return serverQueue(body.songIds as string[], body.currentSongId as string, body.positionMs as number, isoAt(20_000 + serverWriteCounter));
    };

    // Local queue replaces server queue while status='playing' (position ticks would fire).
    act(() => usePlayer.getState().playQueue([song('mine')], 0));
    await settle(2000);
    expect(queuePuts()).toHaveLength(1);

    // Advance 5 minutes: neither position checkpoints nor timers may retry-loop on 409,
    // and remote conflict must not stomp active local queue mid-session.
    await settle(300_000);
    expect(queuePuts()).toHaveLength(1);
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['mine']);

    // Next local queue action re-arms push with conflict's newer baseUpdatedAt.
    act(() => usePlayer.getState().playQueue([song('mine2')], 0));
    await settle(2000);
    expect(queuePuts()).toHaveLength(2);
    expect(JSON.parse(String(queuePuts()[1][1]?.body)).baseUpdatedAt).toBe('2026-12-23T11:00:00.000Z');
  });

  it('isolates users on switch and ignores late in-flight responses from the previous user', async () => {
    serverState = serverQueue(['u1-a'], 'u1-a', 1000, '2026-12-23T10:00:00.000Z');
    const view = renderAudio('user-1');
    await settle();
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['u1-a']);

    // Switching to user-2 adopts user-2's server queue under its own lastSynced key
    // (user-2's marker is independent of user-1's newer timestamp).
    meGetHandlers.push(() => Promise.resolve(serverQueue(['u2-song'], 'u2-song', 2222, '2026-12-23T08:00:00.000Z')));
    view.rerender(<AudioController userId="user-2" />);
    await settle();
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['u2-song']);
    expect(usePlayer.getState().currentSong?.id).toBe('u2-song');
    expect(usePlayer.getState().status).toBe('paused');
    await settle(60_000);
    for (const [, opts] of queuePuts()) {
      expect(JSON.parse(String(opts?.body)).songIds).not.toContain('u1-a');
    }
  });

  it('a late GET resolving after user switch never overwrites the new user queue or pushes it', async () => {
    let resolveLate!: (v: WirePlayQueueState) => void;
    const latePromise = new Promise<WirePlayQueueState>((r) => { resolveLate = r; });
    meGetHandlers.push(() => latePromise);
    meGetHandlers.push(() => Promise.resolve(serverQueue(['u2-song'], 'u2-song', 2222, '2026-12-23T08:00:00.000Z')));

    const view = renderAudio('user-1');
    view.rerender(<AudioController userId="user-2" />);
    await settle();
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['u2-song']);

    await act(async () => {
      resolveLate(serverQueue(['u1-late'], 'u1-late', 555, '2026-12-23T12:00:00.000Z'));
      await latePromise;
    });
    await settle(10_000);
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['u2-song']);
    for (const [, opts] of queuePuts()) {
      expect(JSON.parse(String(opts?.body)).songIds).not.toContain('u1-late');
    }
  });

  it('React StrictMode double-effects do not loop or double-apply remote queues', async () => {
    serverState = serverQueue(['s1'], 's1', 12000, '2026-12-23T10:00:00.000Z');
    render(
      <StrictMode>
        <AudioController userId="user-1" />
      </StrictMode>,
    );
    await settle();
    expect(usePlayer.getState().queue.map((s) => s.id)).toEqual(['s1']);
    await settle(120_000);
    // Paused after restore -> no position checkpoint pushes and no adopt echo pushes.
    expect(queuePuts()).toHaveLength(0);
  });
});
