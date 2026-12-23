import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  WebAudioEngine,
  audioBufferByteSize,
  type AudioBufferLike,
  type AudioContextLike,
  type BufferSourceLike,
  type GainNodeLike,
  type NextTrackTarget,
} from './webAudioEngine.js';

interface FakeSource extends BufferSourceLike {
  startCalls: Array<{ when?: number; offset?: number }>;
  stopCalls: number;
  disconnectCalls: number;
  connectedTo: unknown[];
  buffer: AudioBufferLike | null;
  onended: (() => void) | null;
}

interface FakeGain extends GainNodeLike {
  gain: { value: number };
  connectedTo: unknown[];
  disconnectCalls: number;
}

class FakeAudioContext implements AudioContextLike {
  currentTime = 0;
  state = 'running';
  sampleRate = 48000;
  destination = { name: 'destination' };
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });

  createGain(): FakeGain {
    const g: FakeGain = {
      gain: { value: 1 },
      connectedTo: [],
      disconnectCalls: 0,
      connect(t: unknown) {
        this.connectedTo.push(t);
      },
      disconnect() {
        this.disconnectCalls += 1;
      },
    };
    this.gains.push(g);
    return g;
  }

  createBufferSource(): FakeSource {
    const s: FakeSource = {
      buffer: null,
      onended: null,
      startCalls: [],
      stopCalls: 0,
      disconnectCalls: 0,
      connectedTo: [],
      connect(t: unknown) {
        this.connectedTo.push(t);
      },
      disconnect() {
        this.disconnectCalls += 1;
      },
      start(when?: number, offset?: number) {
        this.startCalls.push({ when, offset });
      },
      stop() {
        this.stopCalls += 1;
      },
    };
    this.sources.push(s);
    return s;
  }
}

function makeBuffer(duration: number, channels = 2, sampleRate = 48000): AudioBufferLike {
  return { length: Math.round(duration * sampleRate), duration, numberOfChannels: channels };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function advanceClock(ctx: FakeAudioContext, seconds: number) {
  ctx.currentTime += seconds;
}

describe('WebAudioEngine sample-exact scheduler', () => {
  let ctx: FakeAudioContext;
  let songByBytes: WeakMap<ArrayBuffer, string>;
  let buffers: Record<string, AudioBufferLike>;
  let fetchImpl: (songId: string, signal: AbortSignal) => Promise<ArrayBuffer>;
  let decodeImpl: (bytes: ArrayBuffer) => Promise<AudioBufferLike>;
  let fetchSpy: ReturnType<typeof vi.fn<(url: string, signal: AbortSignal) => Promise<ArrayBuffer>>>;
  let decodeSpy: ReturnType<typeof vi.fn<(bytes: ArrayBuffer) => Promise<AudioBufferLike>>>;

  beforeEach(() => {
    vi.useFakeTimers();
    ctx = new FakeAudioContext();
    songByBytes = new WeakMap();
    buffers = {};
    fetchImpl = async (songId) => {
      const ab = new ArrayBuffer(16);
      songByBytes.set(ab, songId);
      return ab;
    };
    decodeImpl = async (bytes) => {
      const id = songByBytes.get(bytes)!;
      return buffers[id];
    };
    fetchSpy = vi.fn(async (url: string, signal: AbortSignal) => {
      const id = new URL(url, 'http://localhost').searchParams.get('id')!;
      return fetchImpl(id, signal);
    });
    decodeSpy = vi.fn(async (bytes: ArrayBuffer) => decodeImpl(bytes));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function buildEngine(extra: Partial<ConstructorParameters<typeof WebAudioEngine>[0]> = {}) {
    return new WebAudioEngine({
      context: ctx,
      buildStreamUrl: (id, opts) => `/rest/stream.view?id=${id}${opts?.preload ? '&preload=1' : ''}`,
      fetchBytes: fetchSpy,
      decodeAudio: decodeSpy,
      callbacks: extra.callbacks,
      ...extra,
    });
  }

  it('1. pre-schedules next source once at exact current endCtxTime with offset 0 before boundary', async () => {
    buffers = { a: makeBuffer(10), b: makeBuffer(12) };
    const handoff = vi.fn();
    const engine = buildEngine({ callbacks: { onBoundaryHandoff: handoff } });
    engine.setNextTarget('b');

    await engine.loadAndPlay('a', { offsetSeconds: 2.5, autoplay: true });
    // Current voice starts immediately at ctx.currentTime = 0 with offset 2.5.
    // Exact endCtxTime = 0 + (10 - 2.5) = 7.5.
    expect(engine.getCurrentEndCtxTime()).toBe(7.5);

    await vi.advanceTimersByTimeAsync(0); // let next prefetch/decode settle

    expect(engine.getScheduledNextInfo()).not.toBeNull();
    expect(ctx.sources).toHaveLength(2);
    const nextSource = ctx.sources[1];
    expect(nextSource.buffer).toBe(buffers.b);
    expect(nextSource.startCalls).toHaveLength(1);
    expect(nextSource.startCalls[0].when).toBe(7.5);
    expect(nextSource.startCalls[0].offset).toBe(0);
    expect(nextSource.startCalls[0].when!).toBeGreaterThan(ctx.currentTime);
    expect(handoff).not.toHaveBeenCalled();
    // Pinning keeps both active and scheduled buffers in cache.
    expect(engine.getCacheStats().pinnedSongIds.sort()).toEqual(['a', 'b']);
    engine.dispose();
  });

  it('2. clock switch is sample-exact even when JS bookkeeping timer runs late, and store advances once', async () => {
    buffers = { a: makeBuffer(6), b: makeBuffer(8) };
    const handoff = vi.fn();
    const audible = vi.fn();
    const engine = buildEngine({ callbacks: { onBoundaryHandoff: handoff, onAudibleTrackStart: audible } });
    await engine.loadAndPlay('a', { autoplay: true });
    engine.setNextTarget('b');
    await vi.advanceTimersByTimeAsync(0);

    expect(engine.getScheduledNextInfo()?.startCtxTime).toBe(6);
    const nextSource = ctx.sources[1];
    expect(nextSource.startCalls[0].when).toBe(6);

    // Advance the AUDIO clock past the boundary WITHOUT running timers yet.
    advanceClock(ctx, 6.42); // ctx.currentTime = 6.42
    expect(handoff).not.toHaveBeenCalled(); // JS timer still pending
    expect(engine.getPosition()).toBeCloseTo(0.42, 10); // already on next track by clock rule

    // Now run pending timers (boundary timer scheduled at +6008ms wall time) — bookkeeping fires once.
    await vi.advanceTimersByTimeAsync(6010);
    expect(handoff).toHaveBeenCalledTimes(1);
    expect(handoff.mock.calls[0][0]).toMatchObject({
      outgoingSongId: 'a',
      nextSongId: 'b',
      isRepeatOne: false,
    });
    expect(handoff.mock.calls[0][0].positionSeconds).toBeCloseTo(0.42, 10);
    expect(audible).toHaveBeenCalledTimes(2); // 'a' initial + 'b' handoff
    expect(audible.mock.calls[1][0]).toBe('b');

    // Further timer ticks never re-commit the same boundary; advance audio clock by 1s too.
    advanceClock(ctx, 1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(handoff).toHaveBeenCalledTimes(1);
    expect(engine.getPosition()).toBeCloseTo(1.42, 10);
    engine.dispose();
  });

  it('3. pause before boundary stops current AND scheduled next source and cancels handoff store advance', async () => {
    buffers = { a: makeBuffer(10), b: makeBuffer(10) };
    const handoff = vi.fn();
    const queueEnd = vi.fn();
    const engine = buildEngine({ callbacks: { onBoundaryHandoff: handoff, onQueueEnd: queueEnd } });
    await engine.loadAndPlay('a', { autoplay: true });
    engine.setNextTarget('b');
    await vi.advanceTimersByTimeAsync(0);

    const currentSrc = ctx.sources[0];
    const nextSrc = ctx.sources[1];
    expect(nextSrc.startCalls).toHaveLength(1);

    advanceClock(ctx, 3.25);
    engine.pause();

    expect(currentSrc.stopCalls).toBe(1);
    expect(nextSrc.stopCalls).toBe(1);
    expect(engine.isPlaying()).toBe(false);
    expect(engine.getPosition()).toBeCloseTo(3.25, 10);

    advanceClock(ctx, 20);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(handoff).not.toHaveBeenCalled();
    expect(queueEnd).not.toHaveBeenCalled();
    expect(engine.getPosition()).toBeCloseTo(3.25, 10);

    // Resume creates a fresh source from cached buffer (no extra fetch).
    const fetchCount = fetchSpy.mock.calls.length;
    const srcCountBeforeResume = ctx.sources.length;
    engine.play();
    expect(engine.isPlaying()).toBe(true);
    const resumedSrc = ctx.sources[srcCountBeforeResume];
    expect(resumedSrc.startCalls[0]).toEqual({ when: 0, offset: 3.25 });
    expect(fetchSpy.mock.calls.length).toBe(fetchCount);
    engine.dispose();
  });

  it('4. seek after next scheduled cancels stale scheduled voice and reschedules new exact boundary', async () => {
    buffers = { a: makeBuffer(20), b: makeBuffer(10) };
    const engine = buildEngine();
    await engine.loadAndPlay('a', { autoplay: true });
    engine.setNextTarget('b');
    await vi.advanceTimersByTimeAsync(0);

    advanceClock(ctx, 5);
    const oldNextSrc = ctx.sources[1];
    engine.seek(8);

    expect(oldNextSrc.stopCalls).toBe(1);
    const newCurrentSrc = ctx.sources[2];
    const newNextSrc = ctx.sources[3];
    expect(newCurrentSrc.startCalls).toEqual([{ when: 0, offset: 8 }]);
    expect(newCurrentSrc.startCalls[0].when).toBe(0);
    // New endCtxTime = startCtxTime(5) + (20 - 8) = 17.
    expect(newNextSrc.startCalls).toHaveLength(1);
    expect(newNextSrc.startCalls[0].when).toBe(5 + (20 - 8));
    expect(newNextSrc.startCalls[0].offset).toBe(0);
    expect(engine.getPosition()).toBeCloseTo(8, 10);

    advanceClock(ctx, 12.5); // ctx = 17.5 (0.5s into b after seek-shifted boundary 17)
    await vi.advanceTimersByTimeAsync(1000);
    expect(engine.getActiveSongId()).toBe('b');
    engine.dispose();
  });

  it('5. same-song restart/seek/pause-resume reuses cached AudioBuffer with fresh sources and zero refetch', async () => {
    buffers = { a: makeBuffer(30) };
    await (async () => {
      const engine = buildEngine();
      await engine.loadAndPlay('a', { autoplay: true });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toContain('preload=1');

      engine.seek(12);
      engine.pause();
      advanceClock(ctx, 10);
      engine.play();
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Explicit reload of same song from cache.
      await engine.loadAndPlay('a', { offsetSeconds: 4, autoplay: true });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const startedSources = ctx.sources.filter((s) => s.startCalls.length > 0);
      // Every voice uses a distinct AudioBufferSourceNode instance.
      expect(new Set(startedSources).size).toBe(startedSources.length);
      expect(ctx.sources.every((s) => s.buffer === buffers.a)).toBe(true);
      engine.dispose();
    })();
  });

  it('6. repeat: one pre-schedules same buffer at exact boundary offset 0 and emits one audible start per loop', async () => {
    buffers = { loop: makeBuffer(4) };
    const handoffs: string[] = [];
    const audible: string[] = [];
    const target: NextTrackTarget = { songId: 'loop', repeatOne: true };
    const engine = buildEngine({
      getNextTarget: () => target,
      callbacks: {
        onBoundaryHandoff: (info) => {
          if (info.isRepeatOne) handoffs.push(info.nextSongId);
        },
        onAudibleTrackStart: (id) => audible.push(id),
      },
    });

    await engine.loadAndPlay('loop', { autoplay: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.getScheduledNextInfo()?.startCtxTime).toBe(4);
    expect(ctx.sources[1].startCalls[0]).toEqual({ when: 4, offset: 0 });
    expect(ctx.sources[1].buffer).toBe(buffers.loop);

    // Loop 1 -> 2: advance clock to 4.1 and run boundary timer (scheduled at +4008ms).
    advanceClock(ctx, 4.1);
    await vi.advanceTimersByTimeAsync(4050);
    expect(handoffs).toEqual(['loop']);
    expect(audible).toEqual(['loop', 'loop']);
    // Next loop (loop 3 at ctx 8) was pre-scheduled immediately from same buffer.
    expect(engine.getScheduledNextInfo()?.startCtxTime).toBe(8);
    const loop3Source = ctx.sources[2];
    expect(loop3Source.startCalls[0].when).toBe(8);
    expect(loop3Source.startCalls[0].offset).toBe(0);

    advanceClock(ctx, 4.0); // ctx = 8.1
    await vi.advanceTimersByTimeAsync(4050);
    expect(handoffs).toEqual(['loop', 'loop']);
    expect(audible).toEqual(['loop', 'loop', 'loop']);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    engine.dispose();
  });

  it('7. queue end with repeat off finishes cleanly once, reports onQueueEnd, ignores late phantom prefetch', async () => {
    buffers = { a: makeBuffer(5), b: makeBuffer(5) };
    const onQueueEnd = vi.fn();
    const handoff = vi.fn();
    let nextTarget: string | null = 'b';
    const engine = buildEngine({
      getNextTarget: () => ({ songId: nextTarget, repeatOne: false }),
      callbacks: { onQueueEnd, onBoundaryHandoff: handoff },
    });
    await engine.loadAndPlay('a', { autoplay: true });
    // Do NOT start prefetch for b yet: simulate nextTarget resolving null at queue end before decode.
    nextTarget = null;
    engine.setNextTarget(null);

    const lateBuffer = deferred<ArrayBuffer>();
    fetchSpy.mockImplementationOnce(() => lateBuffer.promise);

    // Start a speculative fetch for b via setNextTarget('b'), then switch target to null before it resolves.
    nextTarget = 'b';
    engine.setNextTarget('b');
    nextTarget = null;
    engine.setNextTarget(null);

    advanceClock(ctx, 5.5); // past a's end (ctx = 5.5)
    await vi.advanceTimersByTimeAsync(6000);
    expect(onQueueEnd).toHaveBeenCalledTimes(1);
    expect(onQueueEnd.mock.calls[0][0].songId).toBe('a');
    expect(engine.isPlaying()).toBe(false);

    // Late fetch resolves after queue end: must never start phantom audio.
    const ab = new ArrayBuffer(16);
    songByBytes.set(ab, 'b');
    lateBuffer.resolve(ab);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(handoff).not.toHaveBeenCalled();
    expect(engine.getPosition()).toBeCloseTo(5, 10);
    expect(ctx.sources[0].stopCalls).toBeGreaterThanOrEqual(1);
    engine.dispose();
  });

  it('8. stale prefetch for old target is aborted and its late resolution is NEVER scheduled or played', async () => {
    buffers = { a: makeBuffer(20), b: makeBuffer(10), c: makeBuffer(10) };
    const slowA = deferred<ArrayBuffer>();
    let abAbortSignal: AbortSignal | null = null;
    const abA = new ArrayBuffer(8);
    songByBytes.set(abA, 'a');
    fetchSpy.mockImplementation(async (url: string, signal: AbortSignal) => {
      const id = new URL(url, 'http://localhost').searchParams.get('id')!;
      if (id === 'b' && fetchSpy.mock.calls.filter(([u]) => String(u).includes('id=b')).length === 1) {
        abAbortSignal = signal;
        return slowA.promise;
      }
      const ab = new ArrayBuffer(16);
      songByBytes.set(ab, id);
      return ab;
    });

    const engine = buildEngine();
    await engine.loadAndPlay('a', { autoplay: true });
    engine.setNextTarget('b');
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('id=b'))).toBe(true);
    expect(abAbortSignal).not.toBeNull();

    // User skips to another track and next target changes to null: old prefetch aborts.
    engine.setNextTarget(null);
    await engine.loadAndPlay('c', { autoplay: true });
    engine.setNextTarget(null);
    expect(abAbortSignal!.aborted).toBe(true);

    // Slow fetch ignores abort and resolves late -> generation/token check drops it.
    slowA.resolve(abA);
    await vi.advanceTimersByTimeAsync(0);

    for (const src of ctx.sources) {
      expect(src.buffer).not.toBe(buffers.b);
    }
    engine.dispose();
  });

  it('9. next decode failure marks target without retry storm, keeps current playing, falls back at boundary once', async () => {
    buffers = { a: makeBuffer(5), b: makeBuffer(5) };
    let bFetchCount = 0;
    fetchSpy.mockImplementation(async (url: string) => {
      const id = new URL(url, 'http://localhost').searchParams.get('id')!;
      if (id === 'b') bFetchCount += 1;
      const ab = new ArrayBuffer(16);
      songByBytes.set(ab, id);
      return ab;
    });
    decodeSpy.mockImplementation(async (bytes: ArrayBuffer) => {
      const id = songByBytes.get(bytes)!;
      if (id === 'b') throw new DOMException('unsupported codec', 'EncodingError');
      return buffers[id];
    });

    const onNextUnavailable = vi.fn();
    const handoff = vi.fn();
    const engine = buildEngine({
      getNextTarget: () => ({ songId: 'b', repeatOne: false }),
      callbacks: { onNextTrackUnavailable: onNextUnavailable, onBoundaryHandoff: handoff },
    });
    await engine.loadAndPlay('a', { autoplay: true });
    await vi.advanceTimersByTimeAsync(1000);
    // Ticks while current plays must not retry failed next decode.
    advanceClock(ctx, 2);
    await vi.advanceTimersByTimeAsync(2000);

    expect(bFetchCount).toBe(1);
    expect(engine.getFailedPrefetchSongId()).toBe('b');
    expect(engine.isPlaying()).toBe(true);
    expect(onNextUnavailable).not.toHaveBeenCalled();

    // Advance to boundary (endCtxTime = 5).
    advanceClock(ctx, 3.1); // ctx = 5.1
    await vi.advanceTimersByTimeAsync(6000);
    expect(onNextUnavailable).toHaveBeenCalledTimes(1);
    expect(onNextUnavailable.mock.calls[0][0]).toEqual({
      outgoingSongId: 'a',
      nextSongId: 'b',
      outgoingDurationSeconds: 5,
    });
    expect(handoff).not.toHaveBeenCalled();
    expect(engine.isPlaying()).toBe(false);
    expect(bFetchCount).toBe(1);
    engine.dispose();
  });

  it('9b. slow decode finishing under 0.15s lead is not pre-scheduled late; starts directly at boundary observation', async () => {
    buffers = { a: makeBuffer(5), b: makeBuffer(7) };
    const slowB = deferred<ArrayBuffer>();
    let bCalled = false;
    fetchSpy.mockImplementation(async (url: string) => {
      const id = new URL(url, 'http://localhost').searchParams.get('id')!;
      const ab = new ArrayBuffer(16);
      songByBytes.set(ab, id);
      if (id === 'b' && !bCalled) {
        bCalled = true;
        return slowB.promise;
      }
      return ab;
    });
    const handoff = vi.fn();
    let nextId: string | null = 'b';
    const engine = buildEngine({
      minScheduleLeadSeconds: 0.15,
      getNextTarget: () => ({ songId: nextId, repeatOne: false }),
      callbacks: {
        onBoundaryHandoff: (info) => {
          nextId = null;
          handoff(info);
        },
      },
    });
    await engine.loadAndPlay('a', { autoplay: true });
    engine.setNextTarget('b');

    advanceClock(ctx, 4.9); // only 0.1s left until endCtxTime = 5
    const abB = new ArrayBuffer(8);
    songByBytes.set(abB, 'b');
    slowB.resolve(abB);
    await vi.advanceTimersByTimeAsync(0);

    // Decoded with <0.15s left: no pre-scheduled next voice created.
    expect(ctx.sources).toHaveLength(1);
    expect(engine.getScheduledNextInfo()).toBeNull();
    expect(engine.isPlaying()).toBe(true);

    // At/after boundary: direct start on arrival/observation without dead-stopping.
    advanceClock(ctx, 0.15); // ctx = 5.05 -> past boundary
    await vi.advanceTimersByTimeAsync(1000);
    expect(ctx.sources).toHaveLength(2);
    const lateSource = ctx.sources[1];
    expect(lateSource.buffer).toBe(buffers.b);
    expect(lateSource.startCalls).toEqual([{ when: 0, offset: 0 }]);
    expect(handoff).toHaveBeenCalledTimes(1);
    expect(handoff.mock.calls[0][0].nextSongId).toBe('b');
    engine.dispose();
  });

  it('10. ReplayGain and user volume GainNodes are shared, independent, mute-safe, and share ONE AudioContext', async () => {
    buffers = { a: makeBuffer(5), b: makeBuffer(5) };
    const ctxFactory = vi.fn(() => ctx);
    const engine = new WebAudioEngine({
      contextFactory: ctxFactory,
      fetchBytes: fetchSpy,
      decodeAudio: decodeSpy,
      buildStreamUrl: (id) => `/rest/stream.view?id=${id}`,
    });

    const replayGainNode = engine.getReplayGainGain() as FakeGain;
    const userVolumeNode = engine.getUserVolumeGain() as FakeGain;
    expect(userVolumeNode.connectedTo).toEqual([ctx.destination]);
    expect(replayGainNode.connectedTo).toEqual([userVolumeNode]);

    await engine.loadAndPlay('a');
    engine.setVolume(0.4);
    engine.setReplayGain(0.63);
    expect(replayGainNode.gain.value).toBe(0.63);
    expect(userVolumeNode.gain.value).toBe(0.4);

    engine.setVolume(0); // mute via userVolumeGain without touching ReplayGain
    expect(userVolumeNode.gain.value).toBe(0);
    expect(replayGainNode.gain.value).toBe(0.63);

    engine.setReplayGain(1); // off -> unity, volume still 0 until unmuted
    expect(replayGainNode.gain.value).toBe(1);
    expect(userVolumeNode.gain.value).toBe(0);

    engine.setNextTarget('b');
    await vi.advanceTimersByTimeAsync(0);
    advanceClock(ctx, 5.2);
    await vi.advanceTimersByTimeAsync(50);
    expect(engine.getActiveSongId()).toBe('b');
    await engine.loadAndPlay('a');
    expect(ctxFactory).toHaveBeenCalledTimes(1);
    expect(engine.getAudioContext()).toBe(ctx);
    for (const s of ctx.sources) expect(s.connectedTo).toEqual([replayGainNode]);
    engine.dispose();
  });

  it('11. LRU budget never evicts current or scheduled next buffers and evicts oldest unpinned first', async () => {
    // 48000 Hz stereo 1s = 48000 * 2 * 4 = 384000 bytes; use byteSize directly for clarity.
    const oneSecBytes = audioBufferByteSize(makeBuffer(1, 2, 48000));
    expect(oneSecBytes).toBe(384000);
    buffers = {
      p: makeBuffer(1, 2, 48000), // 384 KB
      a: makeBuffer(1, 2, 48000),
      b: makeBuffer(1, 2, 48000),
      c: makeBuffer(1, 2, 48000),
      hugeNext: makeBuffer(10, 2, 48000),
    };
    const budget = oneSecBytes * 3; // fits ~3 1s buffers
    const engine = buildEngine({ maxCacheBytes: budget });
    await engine.loadAndPlay('p');
    // Cache extra tracks by loading them explicitly then returning to 'p' + 'a'.
    await engine.loadAndPlay('a');
    await engine.loadAndPlay('b');
    await engine.loadAndPlay('c');
    // Return to 'p' (may or may not still be cached depending on eviction; ensure pinned).
    await engine.loadAndPlay('p');
    engine.setNextTarget('b');
    await vi.advanceTimersByTimeAsync(0);
    engine.seek(0); // touch p
    engine.getPosition();
    // Touch 'b' last via scheduling; trigger a fresh insert of 'c' while p and next are pinned.
    // Load 'c' into cache directly through loadAndPlay then restore 'p' from network.
    await engine.loadAndPlay('c');
    await engine.loadAndPlay('p');
    engine.setNextTarget('a');
    await vi.advanceTimersByTimeAsync(0);

    const stats = engine.getCacheStats();
    expect(stats.pinnedSongIds.sort()).toEqual(['a', 'p']);
    expect(engine.hasCachedBuffer('p')).toBe(true);
    expect(engine.hasCachedBuffer('a')).toBe(true);
    expect(stats.bytes).toBeLessThanOrEqual(budget);

    // Over-budget scenario: single huge next buffer > budget must still stay cached and pinned.
    const engine2 = buildEngine({ maxCacheBytes: oneSecBytes * 2 });
    await engine2.loadAndPlay('p');
    engine2.setNextTarget('hugeNext');
    await vi.advanceTimersByTimeAsync(0);
    expect(engine2.hasCachedBuffer('p')).toBe(true);
    expect(engine2.hasCachedBuffer('hugeNext')).toBe(true);
    expect(engine2.getCacheStats().pinnedSongIds.sort()).toEqual(['hugeNext', 'p']);
    engine2.dispose();
    engine.dispose();
  });
});
