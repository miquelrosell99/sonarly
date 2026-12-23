import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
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
  (ctx as unknown as Record<string, unknown>).createMediaElementSource = () => {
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
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.gains).toHaveLength(1);
    expect(source.connections).toEqual([gainNode]);
    expect(gainNode.connections).toEqual([ctx.destination]);

    expect(gainNode.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 9);
    expect(audio.volume).toBeCloseTo(0.4, 9);
    expect(audio.src).not.toContain('replayGain=');

    // Album -3 dB + preamp +2 dB = -1 dB total on the SAME graph.
    rerender(<AudioController replayGainMode="album" replayGainPreampDb={2} />);
    expect(contexts).toHaveLength(1);
    expect(ctx.sources).toHaveLength(1);
    expect(gainNode.gain.value).toBeCloseTo(Math.pow(10, -1 / 20), 9);

    rerender(<AudioController replayGainMode="off" />);
    expect(gainNode.gain.value).toBe(1);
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
    const fallbackAudio = fallback.container.querySelector('audio') as HTMLAudioElement;
    act(() => {
      usePlayer.setState({ volume: 0.8 });
      usePlayer.getState().playQueue([songWithGain()], 0);
    });
    expect(contexts).toHaveLength(0);
    expect(fallbackAudio.volume).toBeCloseTo(0.8 * Math.pow(10, -10 / 20), 6);
  });
});
