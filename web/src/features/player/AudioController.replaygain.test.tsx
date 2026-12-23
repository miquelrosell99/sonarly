import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { AudioController } from './AudioController.js';
import { usePlayer, resetPlayer, type PlayerSong } from '../../stores/playerStore.js';

vi.mock('../../lib/api.js', () => ({
  api: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../contexts/NotificationContext.js', () => ({
  useNotification: () => ({ notify: vi.fn() }),
}));
vi.mock('../../hooks/useAutoDj.js', () => ({ useAutoDj: vi.fn() }));

interface MockNode { connections: MockNode[]; connect: (target: MockNode) => void }
interface MockGain { gain: { value: number }; connections: MockNode[]; connect: (t: MockNode) => void }
interface MockCtx {
  state: string;
  destination: MockNode;
  sources: MockNode[];
  gains: MockGain[];
  resume: ReturnType<typeof vi.fn>;
}

function makeNode(): MockNode {
  const node: MockNode = { connections: [], connect: (t) => { node.connections.push(t); } };
  return node;
}

const contexts: MockCtx[] = [];
let elementSourceCalls = new WeakMap<HTMLMediaElement, number>();

function createMockContext(): MockCtx {
  const ctx: MockCtx = {
    state: 'suspended',
    destination: makeNode(),
    sources: [],
    gains: [],
    resume: vi.fn().mockImplementation(() => {
      ctx.state = 'running';
      return Promise.resolve();
    }),
  };
  (ctx as unknown as Record<string, unknown>).createMediaElementSource = (el: HTMLMediaElement) => {
    elementSourceCalls.set(el, (elementSourceCalls.get(el) ?? 0) + 1);
    const src = makeNode();
    ctx.sources.push(src);
    return src;
  };
  (ctx as unknown as Record<string, unknown>).createGain = () => {
    const g: MockGain = { gain: { value: 1 }, ...makeNode() } as MockGain;
    g.connect = (t: MockNode) => { g.connections.push(t); };
    ctx.gains.push(g);
    return g;
  };
  contexts.push(ctx);
  return ctx;
}

function MockAudioContextCtor(this: unknown) {
  return createMockContext();
}

function songWithGain(): PlayerSong {
  return {
    id: 'rg-1', title: 'RG Song', duration: 200,
    replayGain: -6, replayGainAlbum: -3,
  } as PlayerSong;
}

beforeEach(() => {
  contexts.length = 0;
  elementSourceCalls = new WeakMap();
  resetPlayer();
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  window.HTMLMediaElement.prototype.pause = vi.fn();
  window.HTMLMediaElement.prototype.load = vi.fn();
  Object.defineProperty(window, 'AudioContext', { value: MockAudioContextCtor, configurable: true, writable: true });
});

afterEach(() => {
  cleanup();
  resetPlayer();
  delete (window as unknown as Record<string, unknown>).AudioContext;
});

describe('AudioController Web Audio ReplayGain (single application)', () => {
  it('creates one graph per audio element, sets GainNode to factor while preserving user volume, and never puts server replayGain on stream URLs', () => {
    const { container, rerender } = render(<AudioController replayGainMode="track" />);
    const audio = container.querySelector('audio') as HTMLAudioElement;

    act(() => {
      usePlayer.setState({ volume: 0.4 });
      usePlayer.getState().playQueue([songWithGain()], 0);
    });

    expect(contexts).toHaveLength(1);
    const ctx = contexts[0] as unknown as ReturnType<typeof createMockContext> & {
      createGain: () => MockGain;
    };
    const source = ctx.sources[0];
    const gainNode = ctx.gains[0] as MockGain & { connections: MockNode[] };
    // Both A/B decks share ONE AudioContext and each has its own source + GainNode.
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.gains).toHaveLength(2);
    for (const deckSource of ctx.sources) {
      expect(deckSource.connections).toHaveLength(1);
      expect(gainNode.connections).toContain(ctx.destination);
    }
    expect(source.connections).toEqual([gainNode]);

    const bothGains = () => ctx.gains.map((g) => g.gain.value);
    for (const g of ctx.gains) {
      expect(g.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);
      expect(g.connections).toEqual([ctx.destination]);
    }
    expect(audio.volume).toBeCloseTo(0.4, 9);
    expect((container.querySelectorAll('audio')[1] as HTMLAudioElement).volume).toBeCloseTo(0.4, 9);
    expect(audio.src).not.toContain('replayGain=');

    // Album -3 dB + preamp +2 dB = -1 dB total on BOTH deck gains.
    rerender(<AudioController replayGainMode="album" replayGainPreampDb={2} />);
    expect(contexts).toHaveLength(1);
    expect(ctx.sources).toHaveLength(2);
    expect(bothGains().every((v) => Math.abs(v - Math.pow(10, -1 / 20)) < 1e-9)).toBe(true);

    rerender(<AudioController replayGainMode="off" />);
    expect(bothGains()).toEqual([1, 1]);
    expect(audio.volume).toBeCloseTo(0.4, 9);
  });

  it('resumes a suspended AudioContext when playback is playing and falls back to element volume when Web Audio is missing', () => {
    const { rerender } = render(<AudioController replayGainMode="track" />);
    act(() => {
      usePlayer.setState({ volume: 0.8, status: 'playing' });
      usePlayer.getState().playQueue([songWithGain()], 0);
    });
    expect(contexts).toHaveLength(1);
    expect(contexts[0].resume).toHaveBeenCalled();
    expect(contexts[0].state).toBe('running');

    rerender(<AudioController replayGainMode="track" />);
    cleanup();
    resetPlayer();
    contexts.length = 0;
    delete (window as unknown as Record<string, unknown>).AudioContext;

    const fallback = render(<AudioController replayGainMode="track" replayGainPreampDb={-4} />);
    act(() => {
      usePlayer.setState({ volume: 0.8 });
      usePlayer.getState().playQueue([songWithGain()], 0);
    });
    expect(contexts).toHaveLength(0);
    for (const el of Array.from(fallback.container.querySelectorAll('audio'))) {
      expect((el as HTMLAudioElement).volume).toBeCloseTo(0.8 * Math.pow(10, -10 / 20), 6);
    }
  });

  it('keeps both deck gains and volume synced across a gapless handoff and StrictMode without duplicate sources', () => {
    const { container, rerender } = render(
      <StrictMode>
        <AudioController replayGainMode="track" />
      </StrictMode>,
    );
    const decks = Array.from(container.querySelectorAll('audio')) as HTMLAudioElement[];
    for (const d of decks) expect(elementSourceCalls.get(d)).toBe(1);

    act(() => {
      usePlayer.getState().playQueue([songWithGain(), { ...songWithGain(), id: 'rg-2', title: 'RG Two' } as PlayerSong], 0);
      usePlayer.setState({ volume: 0.5 });
    });
    // Enter preload window for the 200s second track.
    act(() => {
      decks[0].currentTime = 180;
      fireEvent.timeUpdate(decks[0]);
    });
    const deckBSrcBefore = decks[1].getAttribute('src');
    expect(deckBSrcBefore).toContain('preload=1');
    expect(contexts).toHaveLength(1);
    const ctx = contexts[0];
    expect(ctx.sources).toHaveLength(2);
    for (const g of ctx.gains) expect(g.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);

    act(() => {
      fireEvent.ended(decks[0]);
    });
    expect(usePlayer.getState().currentSong?.id).toBe('rg-2');
    expect(decks[0].getAttribute('src')).toBeTruthy();
    expect(ctx.sources).toHaveLength(2);
    for (const g of ctx.gains) expect(g.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);
    expect(decks[1].volume).toBeCloseTo(0.5, 9);
    // Source nodes never duplicated per element (count stays 2 for 2 elements).
    rerender(
      <StrictMode>
        <AudioController replayGainMode="track" replayGainPreampDb={-3} />
      </StrictMode>,
    );
    for (const d of decks) expect(elementSourceCalls.get(d)).toBe(1);
    for (const g of ctx.gains) expect(g.gain.value).toBeCloseTo(Math.pow(10, -9 / 20), 9);
  });
});
