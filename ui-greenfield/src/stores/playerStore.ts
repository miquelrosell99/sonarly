import { create } from 'zustand';
import type { Track } from '@/features/library/domain/types';

export type QueueItem = { queueId: string; track: Track };
export type RepeatMode = 'off' | 'all' | 'one';

let queueSeq = 0;
const nextQueueId = () => `q-${++queueSeq}`;

const PREFS_KEY = 'sonarly-player-prefs:v1';

function readPrefs(): { volume: number; shuffle: boolean; repeat: RepeatMode } {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? 'null');
    if (parsed && typeof parsed === 'object') {
      return {
        volume: typeof parsed.volume === 'number' ? Math.min(100, Math.max(0, parsed.volume)) : 72,
        shuffle: Boolean(parsed.shuffle),
        repeat: parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off',
      };
    }
  } catch {
    // Ignore unavailable storage.
  }
  return { volume: 72, shuffle: false, repeat: 'off' };
}

function persistPrefs(state: { volume: number; shuffle: boolean; repeat: RepeatMode }) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ volume: state.volume, shuffle: state.shuffle, repeat: state.repeat }));
  } catch {
    // In-memory state remains authoritative.
  }
}

export type PlayerState = {
  queue: QueueItem[];
  currentIndex: number;
  isPlaying: boolean;
  positionSec: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isQueueOpen: boolean;
  playTracks: (tracks: readonly Track[], startIndex?: number) => void;
  playAtQueueIndex: (index: number) => void;
  togglePlay: (fallbackTracks?: readonly Track[]) => void;
  next: () => void;
  prev: () => void;
  tick: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (tracks: readonly Track[]) => void;
  playNext: (tracks: readonly Track[]) => void;
  removeFromQueue: (queueId: string) => void;
  restoreToQueue: (item: QueueItem, index: number) => void;
  clearQueue: () => void;
  setQueueOpen: (open: boolean) => void;
};

export const usePlayerStore = create<PlayerState>((set, get) => {
  const prefs = typeof window === 'undefined' ? { volume: 72, shuffle: false, repeat: 'off' as RepeatMode } : readPrefs();

  const advance = (direction: 1 | -1) => {
    const s = get();
    if (s.queue.length === 0) return;
    let nextIndex: number;
    if (direction === 1 && s.shuffle && s.queue.length > 1) {
      do {
        nextIndex = Math.floor(Math.random() * s.queue.length);
      } while (nextIndex === s.currentIndex);
    } else {
      nextIndex = s.currentIndex + direction;
    }
    if (nextIndex >= s.queue.length) {
      if (s.repeat === 'all' || direction === 1) {
        if (s.repeat === 'all' || s.shuffle) nextIndex = 0;
        else {
          set({ isPlaying: false, positionSec: 0, currentIndex: 0 });
          return;
        }
      } else nextIndex = 0;
    }
    if (nextIndex < 0) nextIndex = 0;
    set({ currentIndex: nextIndex, positionSec: 0, isPlaying: true });
  };

  return {
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    positionSec: 0,
    volume: prefs.volume,
    isMuted: false,
    shuffle: prefs.shuffle,
    repeat: prefs.repeat,
    isQueueOpen: false,

    playTracks: (tracks, startIndex = 0) => {
      if (tracks.length === 0) return;
      const clamped = Math.max(0, Math.min(startIndex, tracks.length - 1));
      set({
        queue: tracks.map((track) => ({ queueId: nextQueueId(), track })),
        currentIndex: clamped,
        positionSec: 0,
        isPlaying: true,
      });
    },
    playAtQueueIndex: (index) => {
      if (index < 0 || index >= get().queue.length) return;
      set({ currentIndex: index, positionSec: 0, isPlaying: true });
    },
    togglePlay: (fallbackTracks) => {
      const s = get();
      if (s.queue.length === 0 || s.currentIndex < 0) {
        if (fallbackTracks && fallbackTracks.length > 0) get().playTracks(fallbackTracks, 0);
        return;
      }
      set({ isPlaying: !s.isPlaying });
    },
    next: () => advance(1),
    prev: () => {
      if (get().positionSec > 3) {
        set({ positionSec: 0 });
        return;
      }
      advance(-1);
    },
    tick: () => {
      const s = get();
      if (!s.isPlaying || s.currentIndex < 0 || s.queue[s.currentIndex] === undefined) return;
      const currentItem = s.queue[s.currentIndex];
      if (!currentItem) return;
      const current = currentItem.track;
      const nextPos = s.positionSec + 1;
      if (nextPos >= current.durationSec) {
        if (s.repeat === 'one') {
          set({ positionSec: 0 });
        } else {
          advance(1);
        }
      } else {
        set({ positionSec: nextPos });
      }
    },
    seek: (seconds) => {
      const s = get();
      const current = s.queue[s.currentIndex]?.track;
      if (!current) return;
      set({ positionSec: Math.max(0, Math.min(current.durationSec, Math.round(seconds))) });
    },
    setVolume: (volume) => {
      const v = Math.min(100, Math.max(0, volume));
      set({ volume: v, isMuted: v === 0 });
      persistPrefs({ volume: v, shuffle: get().shuffle, repeat: get().repeat });
    },
    toggleMute: () => set((s) => ({ isMuted: !s.isMuted })),
    toggleShuffle: () => {
      const shuffle = !get().shuffle;
      set({ shuffle });
      persistPrefs({ volume: get().volume, shuffle, repeat: get().repeat });
    },
    cycleRepeat: () => {
      const order: RepeatMode[] = ['off', 'all', 'one'];
      const repeat = order[(order.indexOf(get().repeat) + 1) % order.length] ?? 'off';
      set({ repeat });
      persistPrefs({ volume: get().volume, shuffle: get().shuffle, repeat });
    },
    addToQueue: (tracks) => {
      if (tracks.length === 0) return;
      set((s) => {
        const items = tracks.map((track) => ({ queueId: nextQueueId(), track }));
        if (s.currentIndex < 0) return { queue: items, currentIndex: 0 };
        return { queue: [...s.queue, ...items] };
      });
    },
    playNext: (tracks) => {
      if (tracks.length === 0) return;
      set((s) => {
        const items = tracks.map((track) => ({ queueId: nextQueueId(), track }));
        if (s.currentIndex < 0) return { queue: items, currentIndex: 0, isPlaying: true };
        const copy = [...s.queue];
        copy.splice(s.currentIndex + 1, 0, ...items);
        return { queue: copy };
      });
    },
    removeFromQueue: (queueId) => {
      set((s) => {
        const idx = s.queue.findIndex((item) => item.queueId === queueId);
        if (idx === -1) return s;
        const queue = s.queue.filter((item) => item.queueId !== queueId);
        if (queue.length === 0) return { queue, currentIndex: -1, isPlaying: false, positionSec: 0 };
        let currentIndex = s.currentIndex;
        if (idx < currentIndex) currentIndex -= 1;
        else if (idx === currentIndex) {
          if (currentIndex >= queue.length) currentIndex = queue.length - 1;
          return { queue, currentIndex, positionSec: 0 };
        }
        return { queue, currentIndex };
      });
    },
    restoreToQueue: (item, index) => {
      set((s) => {
        if (s.queue.some((q) => q.queueId === item.queueId)) return s;
        const queue = [...s.queue];
        const at = Math.max(0, Math.min(index, queue.length));
        queue.splice(at, 0, item);
        return { queue, currentIndex: s.currentIndex < 0 ? at : (at <= s.currentIndex ? s.currentIndex + 1 : s.currentIndex) };
      });
    },
    clearQueue: () => set({ queue: [], currentIndex: -1, isPlaying: false, positionSec: 0 }),
    setQueueOpen: (open) => set({ isQueueOpen: open }),
  };
});

export function selectCurrentTrack(state: PlayerState): Track | null {
  const item = state.queue[state.currentIndex];
  return item ? item.track : null;
}
