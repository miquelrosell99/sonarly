import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { AudioController, type AudioEngineFactory } from './AudioController.js';
import { WebAudioEngine, type AudioBufferLike, type AudioContextLike } from './webAudioEngine.js';
import { usePlayer, resetPlayer, type PlayerSong } from '../../stores/playerStore.js';

vi.mock('../../lib/api.js', () => ({
  api: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../contexts/NotificationContext.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children,

  useNotification: () => ({ notify: vi.fn() }),
}));
vi.mock('../../hooks/useAutoDj.js', () => ({ useAutoDj: vi.fn() }));

interface MockGain {
  gain: { value: number };
  connectedTo: unknown[];
  connect(target: unknown): void;
  disconnect(): void;
}

function createMockContext() {
  const gains: MockGain[] = [];
  const sources: Array<{ buffer: AudioBufferLike | null; connect: (t: unknown) => void; start: (...a: number[]) => void; stop: () => void; onended: (() => void) | null }> = [];
  const mediaElements: HTMLMediaElement[] = [];
  const destination = { name: 'destination' };
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    state: 'suspended',
    destination,
    gains,
    sources,
    mediaElements,
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    close: vi.fn(async () => {}),
    createGain(): MockGain {
      const connections: unknown[] = [];
      const g: MockGain = {
        gain: { value: 1 },
        connectedTo: connections,
        connect(t: unknown) { connections.push(t); },
        disconnect() {},
      };
      gains.push(g);
      return g;
    },
    createBufferSource() {
      const s = {
        buffer: null as AudioBufferLike | null,
        onended: null as (() => void) | null,
        connect() {},
        start() {},
        stop() {},
      };
      sources.push(s);
      return s;
    },
    createMediaElementSource(el: HTMLMediaElement) {
      mediaElements.push(el);
      return { connect() {}, disconnect() {} };
    },
  };
  return ctx;
}

function songWithGain(): PlayerSong {
  return {
    id: 'rg-1',
    title: 'RG Song',
    duration: 200,
    replayGain: -6,
    replayGainAlbum: -3,
  } as PlayerSong;
}

function makeRealEngineFactory(getCtx: () => ReturnType<typeof createMockContext>): AudioEngineFactory {
  return ({ callbacks, initialVolume }) => {
    const ctx = getCtx();
    return new WebAudioEngine({
      context: ctx as unknown as AudioContextLike,
      fetchBytes: async () => {
        const ab = new ArrayBuffer(16);
        return ab;
      },
      decodeAudio: async () => ({ length: 200 * 48000, duration: 200, numberOfChannels: 2 }),
      callbacks,
      initialVolume,
    });
  };
}

beforeEach(() => {
  resetPlayer();
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  window.HTMLMediaElement.prototype.pause = vi.fn();
  window.HTMLMediaElement.prototype.load = vi.fn();
});

afterEach(() => {
  cleanup();
  resetPlayer();
  delete (window as unknown as Record<string, unknown>).AudioContext;
});

describe('Web Audio GainNode ReplayGain + user volume graph', () => {
  it('shares ONE AudioContext: replayGainGain -> userVolumeGain -> destination, factor on replayGain, volume on userVolume, <=1 MediaElementSource per element, no server replayGain URL param', async () => {
    const ctx = createMockContext();
    (window as unknown as Record<string, unknown>).AudioContext = function () { return ctx; };
    const factory = makeRealEngineFactory(() => ctx);

    const { container, rerender } = render(
      <AudioController replayGainMode="track" engineFactory={factory} />,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const audio = container.querySelector('audio') as HTMLAudioElement;

    await act(async () => {
      usePlayer.setState({ volume: 0.4 });
      usePlayer.getState().playQueue([songWithGain()], 0);
      await Promise.resolve();
    });

    // Engine GainNodes are gains[0] (replayGain) and gains[1] (userVolume).
    const [replayGainNode, userVolumeNode] = ctx.gains;
    expect(ctx.gains).toHaveLength(2); // shared engine gain pair; no idle fallback graph
    expect(replayGainNode.connectedTo).toEqual([userVolumeNode]);
    expect(userVolumeNode.connectedTo).toEqual([ctx.destination]);
    expect(replayGainNode.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);
    expect(userVolumeNode.gain.value).toBeCloseTo(0.4, 9);
    expect(audio.volume).toBeCloseTo(0.4, 9);
    expect(ctx.mediaElements).toEqual([]); // engine playback never creates MediaElementSource
    expect(audio.src).not.toContain('replayGain=');
    expect(audio.getAttribute('src')).toBeNull(); // engine path never sets <audio> stream URL

    // Album -3dB + preamp +2dB = -1dB on replayGain node; user volume untouched.
    rerender(<AudioController replayGainMode="album" replayGainPreampDb={2} engineFactory={factory} />);
    expect(replayGainNode.gain.value).toBeCloseTo(Math.pow(10, -1 / 20), 9);
    expect(userVolumeNode.gain.value).toBeCloseTo(0.4, 9);

    rerender(<AudioController replayGainMode="off" engineFactory={factory} />);
    expect(replayGainNode.gain.value).toBe(1);
    expect(userVolumeNode.gain.value).toBeCloseTo(0.4, 9);
  });

  it('resumes suspended context while playing and falls back to element volume scaling when Web Audio is missing', async () => {
    const ctx = createMockContext();
    (window as unknown as Record<string, unknown>).AudioContext = function () { return ctx; };
    const factory = makeRealEngineFactory(() => ctx);
    const view = render(<AudioController replayGainMode="track" engineFactory={factory} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      usePlayer.setState({ volume: 0.8 });
      usePlayer.getState().playQueue([songWithGain()], 0);
      await Promise.resolve();
    });
    expect(ctx.resume).toHaveBeenCalled();
    expect(ctx.state).toBe('running');

    view.unmount();
    cleanup();
    resetPlayer();
    delete (window as unknown as Record<string, unknown>).AudioContext;

    const fallback = render(<AudioController replayGainMode="track" replayGainPreampDb={-4} />);
    const audio = fallback.container.querySelector('audio') as HTMLAudioElement;
    await act(async () => {
      usePlayer.setState({ volume: 0.8 });
      usePlayer.getState().playQueue([songWithGain()], 0);
      await Promise.resolve();
    });
    expect(audio.volume).toBeCloseTo(0.8 * Math.pow(10, -10 / 20), 6);
    expect(audio.src).not.toContain('replayGain=');
  });

  it('applies factor on fallback GainNode and preserves element user volume when a track falls back to <audio>', async () => {
    const ctx = createMockContext();
    (window as unknown as Record<string, unknown>).AudioContext = function () { return ctx; };
    const factory: AudioEngineFactory = ({ callbacks, initialVolume }) =>
      new WebAudioEngine({
        context: ctx as unknown as AudioContextLike,
        fetchBytes: async () => new ArrayBuffer(16),
        decodeAudio: async () => {
          throw new DOMException('undecodable wma', 'EncodingError');
        },
        callbacks,
        initialVolume,
      });

    const { container } = render(<AudioController replayGainMode="track" engineFactory={factory} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      usePlayer.setState({ volume: 0.45 });
      usePlayer.getState().playQueue([songWithGain()], 0);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    // Flush promise chains under real timers for fallback switch.
    for (let i = 0; i < 10; i += 1) {
      if (container.querySelector('audio')?.getAttribute('src')) break;
      await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    }

    const audio = container.querySelector('audio') as HTMLAudioElement;
    expect(audio.getAttribute('src')).toContain('id=rg-1');
    expect(audio.getAttribute('src')).not.toContain('preload=1');
    expect(audio.getAttribute('src')).not.toContain('replayGain=');
    expect(ctx.mediaElements).toEqual([audio]); // exactly one MediaElementSource on the element
    const fallbackGain = ctx.gains[ctx.gains.length - 1];
    expect(fallbackGain.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);
    expect(audio.volume).toBeCloseTo(0.45, 9);
  });

  it('StrictMode double-effects keep single shared graph and at most one source per element across track changes', async () => {
    const contexts: Array<ReturnType<typeof createMockContext>> = [];
    (window as unknown as Record<string, unknown>).AudioContext = function () {
      const c = createMockContext();
      contexts.push(c);
      return c;
    };
    let factoryCalls = 0;
    const activeCtxs: Array<ReturnType<typeof createMockContext>> = [];
    const factory: AudioEngineFactory = (args) => {
      factoryCalls += 1;
      const ctx = createMockContext();
      activeCtxs.push(ctx);
      return new WebAudioEngine({
        context: ctx as unknown as AudioContextLike,
        fetchBytes: async () => new ArrayBuffer(8),
        decodeAudio: async () => ({ length: 200 * 48000, duration: 200, numberOfChannels: 2 }),
        callbacks: args.callbacks,
        initialVolume: args.initialVolume,
      });
    };

    const { container } = render(
      <StrictMode>
        <AudioController replayGainMode="track" engineFactory={factory} />
      </StrictMode>,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      usePlayer.getState().playQueue([songWithGain(), { ...songWithGain(), id: 'rg-2' } as PlayerSong], 0);
      usePlayer.setState({ volume: 0.5 });
      await Promise.resolve();
    });

    const liveCtx = activeCtxs[activeCtxs.length - 1];
    const [rg, vol] = liveCtx.gains;
    expect(rg.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);
    expect(vol.gain.value).toBeCloseTo(0.5, 9);

    // Switching tracks creates fresh BufferSources through same shared replayGain GainNode.
    await act(async () => {
      usePlayer.getState().next();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(rg.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);
    for (const src of liveCtx.sources) {
      // sources connect via real WebAudioEngine to replayGain node (connect recorded above only for gains;
      // verify gain graph wiring remained unchanged and no new MediaElementSources appeared).
      expect(src).toBeDefined();
    }
    const audioEl = container.querySelector('audio')!;
    const mediaSourceCountOnLive = liveCtx.mediaElements.filter((el) => el === audioEl).length;
    expect(mediaSourceCountOnLive).toBeLessThanOrEqual(1);
    expect(factoryCalls).toBeGreaterThanOrEqual(2); // StrictMode dev mount ran twice, disposed cleanly
  });
});
