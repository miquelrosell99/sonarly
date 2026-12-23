import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { api } from '../../lib/api.js';
import { getShareToken } from '../../lib/shareToken.js';
import { usePlayer } from '../../stores/playerStore.js';
import {
  QUEUE_CHECKPOINT_INTERVAL_MS,
  QUEUE_CHECKPOINT_TICK_MS,
  QUEUE_PUSH_DEBOUNCE_MS,
  alignQueueSongs,
  findBookmarkPositionMs,
  playerQueueSyncKey,
  positionToMs,
  readLastSyncedUpdatedAt,
  resumeSecondsFromMs,
  shouldAdoptServerQueue,
  shouldWriteBookmarkThrottled,
  writeLastSyncedUpdatedAt,
  type BookmarkRow,
  type PendingSeek,
  type WirePlayQueueState,
} from './continuity.js';

interface ContinuityCallbacks {
  onLoadedMetadataRestore: () => void;
  onTimeUpdatePosition: (positionSec: number) => void;
  cancelPendingSeek: () => void;
}

export interface PlaybackPositionAdapter {
  getDuration(): number;
  setPosition(seconds: number): void;
}

type WriteRecord = { songId: string; positionMs: number; atMs: number } | null;

/**
 * Authenticated cross-device playback continuity.
 * Position wire unit is ALWAYS integer milliseconds (bookmark `position` and
 * play-queue `positionMs`); player store/audio seconds convert at the edge.
 * Primary restore source on cross-device queue adoption is play-queue
 * `positionMs`; bookmark `position` is the fallback when keeping a locally
 * rehydrated queue. Restored seeks apply once and user seek/skip wins.
 */
export function usePlaybackContinuity(
  userId: string | undefined,
  audioRef: RefObject<HTMLAudioElement | null>,
  adapterRef?: RefObject<PlaybackPositionAdapter | null>,
): ContinuityCallbacks {
  const userIdRef = useRef<string | undefined>(userId);
  userIdRef.current = userId;
  const pendingSeekRef = useRef<PendingSeek | null>(null);
  const lastPosRef = useRef<{ songId: string; positionMs: number } | null>(null);
  const lastBookmarkWriteRef = useRef<WriteRecord>(null);
  const metadataRef = useRef<{ songId: string; queueIndex: number; playSession: number } | null>(null);
  const userSeekVersionRef = useRef(0);

  const helpers = useMemo(() => {
    const canTrack = () => Boolean(userIdRef.current) && !getShareToken();

    const writeBookmark = (songId: string, positionMs: number, keepalive: boolean) => {
      if (!songId || positionMs <= 0) return;
      lastBookmarkWriteRef.current = { songId, positionMs, atMs: Date.now() };
      api(`/songs/${encodeURIComponent(songId)}/bookmark`, {
        method: 'PUT',
        body: JSON.stringify({ position: positionMs }),
        keepalive,
      }).catch(() => {});
    };

    const flushBookmark = (keepalive: boolean, songId?: string, positionMs?: number) => {
      if (!canTrack()) return;
      const state = usePlayer.getState();
      const last = lastPosRef.current;
      const id = songId ?? last?.songId;
      if (!id) return;
      // Store currentTime reflects a just-issued seek() immediately, whereas
      // audio.currentTime only syncs after React's effect runs.
      const storeMs = state.currentSong?.id === id ? positionToMs(state.currentTime) : 0;
      const posMs = positionMs ?? (storeMs || last?.positionMs || 0);
      if (posMs <= 0) return;
      const prev = lastBookmarkWriteRef.current;
      if (prev && prev.songId === id && prev.positionMs === posMs) return;
      writeBookmark(id, posMs, keepalive);
    };

    const applySeekNow = (pending: PendingSeek) => {
      const state = usePlayer.getState();
      const adapter = adapterRef?.current ?? null;
      if (adapter) {
        if (state.currentSong?.id !== pending.songId) return;
        const seconds = resumeSecondsFromMs(pending.positionMs, adapter.getDuration() || state.duration || 0);
        if (seconds === null) return;
        adapter.setPosition(seconds);
        state.setCurrentTime(seconds);
        lastPosRef.current = { songId: pending.songId, positionMs: positionToMs(seconds) };
        lastBookmarkWriteRef.current = { songId: pending.songId, positionMs: positionToMs(seconds), atMs: Date.now() };
        return;
      }
      const audio = audioRef.current;
      if (!audio || state.currentSong?.id !== pending.songId) return;
      const seconds = resumeSecondsFromMs(pending.positionMs, audio.duration || state.duration || 0);
      if (seconds === null) return;
      audio.currentTime = seconds;
      state.setCurrentTime(seconds);
      lastPosRef.current = { songId: pending.songId, positionMs: positionToMs(seconds) };
      lastBookmarkWriteRef.current = { songId: pending.songId, positionMs: positionToMs(seconds), atMs: Date.now() };
    };

    const scheduleSeek = (pending: PendingSeek) => {
      const meta = metadataRef.current;
      if (meta && meta.songId === pending.songId && meta.queueIndex === pending.queueIndex && meta.playSession === pending.playSession) {
        applySeekNow(pending);
      } else {
        pendingSeekRef.current = pending;
      }
    };

    return { writeBookmark, flushBookmark, applySeekNow, scheduleSeek, canTrack };
  }, [audioRef, adapterRef]);

  useEffect(() => {
    pendingSeekRef.current = null;
    lastPosRef.current = null;
    lastBookmarkWriteRef.current = null;
    metadataRef.current = null;
  }, [userId]);

  useEffect(() => {
    const activeUserId = userId;
    if (!activeUserId || getShareToken()) return;

    let disposed = false;
    let initialized = false;
    let applying = false;
    let serverUpdatedAt: string | null = readLastSyncedUpdatedAt(activeUserId);
    let lastQueueKey = playerQueueSyncKey(usePlayer.getState());
    let backoffUntilQueueChange = false;
    let inFlightPush = false;
    let dirtyDuringFlight = false;
    let pushTimer: ReturnType<typeof setTimeout> | null = null;
    let lastPushAtMs = 0;

    const persistUpdatedAt = (ts: string | null) => {
      serverUpdatedAt = ts;
      writeLastSyncedUpdatedAt(activeUserId, ts);
    };

    const pushQueue = async () => {
      if (disposed || !initialized || backoffUntilQueueChange) return;
      if (inFlightPush) {
        dirtyDuringFlight = true;
        return;
      }
      inFlightPush = true;
      lastPushAtMs = Date.now();
      const state = usePlayer.getState();
      const songIds = state.queue.map((s) => s.id);
      const currentSongId = state.currentSong?.id ?? null;
      const positionMs = positionToMs(state.currentTime);
      try {
        const res = await api<WirePlayQueueState>('/me/play-queue', {
          method: 'PUT',
          body: JSON.stringify({ songIds, currentSongId, positionMs, baseUpdatedAt: serverUpdatedAt }),
          keepalive: true,
        });
        if (!disposed && res.queue) persistUpdatedAt(res.queue.updatedAt ?? serverUpdatedAt);
      } catch (err) {
        if (disposed) return;
        if ((err as { status?: number } | null)?.status === 409) {
          const cq = (err as { body?: Partial<WirePlayQueueState> })?.body?.queue;
          if (cq && Array.isArray(cq.songIds)) {
            persistUpdatedAt(cq.updatedAt ?? serverUpdatedAt);
            const queueMatches =
              JSON.stringify(cq.songIds) === JSON.stringify(songIds) &&
              (cq.currentSongId ?? null) === currentSongId;
            if (!queueMatches) backoffUntilQueueChange = true;
          }
        }
      } finally {
        inFlightPush = false;
        if (!disposed && dirtyDuringFlight) {
          dirtyDuringFlight = false;
          if (pushTimer) clearTimeout(pushTimer);
          pushTimer = setTimeout(() => {
            pushTimer = null;
            void pushQueue();
          }, QUEUE_PUSH_DEBOUNCE_MS);
        }
      }
    };

    const unsubscribe = usePlayer.subscribe((state, prev) => {
      if (applying) {
        lastQueueKey = playerQueueSyncKey(state);
        return;
      }
      if (prev.currentSong?.id !== state.currentSong?.id) {
        const last = lastPosRef.current;
        if (last && last.songId === prev.currentSong?.id) helpers.flushBookmark(true, last.songId, last.positionMs);
        lastPosRef.current = null;
      }
      if (prev.status !== state.status && state.status === 'paused') {
        helpers.flushBookmark(true);
        void pushQueue();
      }
      const nextKey = playerQueueSyncKey(state);
      if (nextKey !== lastQueueKey) {
        lastQueueKey = nextKey;
        backoffUntilQueueChange = false;
        if (!initialized) return;
        if (pushTimer) clearTimeout(pushTimer);
        pushTimer = setTimeout(() => {
          pushTimer = null;
          void pushQueue();
        }, QUEUE_PUSH_DEBOUNCE_MS);
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') helpers.flushBookmark(true);
    };
    const onPageHide = () => helpers.flushBookmark(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    const checkpointTimer = setInterval(() => {
      if (disposed || !initialized || usePlayer.getState().status !== 'playing') return;
      if (Date.now() - lastPushAtMs >= QUEUE_CHECKPOINT_INTERVAL_MS) void pushQueue();
    }, QUEUE_CHECKPOINT_TICK_MS);

    const initialQueueKey = playerQueueSyncKey(usePlayer.getState());
    const userSeekVersionAtStart = userSeekVersionRef.current;
    void (async () => {
      const data = await api<WirePlayQueueState>('/me/play-queue').catch(() => null);
      if (disposed) return;
      if (!data || !data.queue) {
        initialized = true;
        return;
      }
      serverUpdatedAt = data.queue.updatedAt ?? null;
      const q = data.queue;
      if (shouldAdoptServerQueue(q.songIds, q.updatedAt, usePlayer.getState().queue.length, readLastSyncedUpdatedAt(activeUserId))) {
        if (playerQueueSyncKey(usePlayer.getState()) !== initialQueueKey) {
          initialized = true;
          return;
        }
        const songs = alignQueueSongs(q.songIds, data.songs ?? []);
        if (songs.length > 0 && userSeekVersionRef.current === userSeekVersionAtStart) {
          let currentIndex = q.currentSongId ? songs.findIndex((s) => s.id === q.currentSongId) : 0;
          if (currentIndex < 0) currentIndex = 0;
          const currentSong = songs[currentIndex];
          applying = true;
          try {
            usePlayer.setState({
              queue: songs,
              queueIndex: currentIndex,
              currentSong,
              queueContext: null,
              shuffledIndices: [],
              status: 'paused',
              currentTime: 0,
              duration: currentSong.duration ?? 0,
            });
          } finally {
            applying = false;
          }
          lastQueueKey = playerQueueSyncKey(usePlayer.getState());
          if (adapterRef?.current) adapterRef.current.setPosition(0);
          else if (audioRef.current) audioRef.current.currentTime = 0;
          lastPosRef.current = { songId: currentSong.id, positionMs: q.positionMs };
          helpers.scheduleSeek({
            songId: currentSong.id,
            positionMs: q.positionMs,
            queueIndex: currentIndex,
            playSession: usePlayer.getState().playSession,
          });
          persistUpdatedAt(q.updatedAt);
        }
        initialized = true;
        return;
      }

      initialized = true;
      const localSong = usePlayer.getState().currentSong;
      if (localSong) {
        if (q.songIds.length === 0) void pushQueue();
        const localKey = playerQueueSyncKey(usePlayer.getState());
        const localIndex = usePlayer.getState().queueIndex;
        const localSession = usePlayer.getState().playSession;
        const songId = localSong.id;
        const bookmarks = await api<{ bookmarks: BookmarkRow[] }>('/bookmarks').catch(() => null);
        if (disposed || !bookmarks || userSeekVersionRef.current !== userSeekVersionAtStart) return;
        const after = usePlayer.getState();
        if (playerQueueSyncKey(after) !== localKey || after.currentSong?.id !== songId) return;
        const bmMs = findBookmarkPositionMs(bookmarks.bookmarks ?? [], songId);
        if (bmMs !== null && bmMs > 0) {
          helpers.scheduleSeek({ songId, positionMs: bmMs, queueIndex: localIndex, playSession: localSession });
        }
      }
    })();

    return () => {
      disposed = true;
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      clearInterval(checkpointTimer);
      if (pushTimer) clearTimeout(pushTimer);
      pendingSeekRef.current = null;
    };
  }, [userId, audioRef, adapterRef, helpers]);

  return useMemo<ContinuityCallbacks>(() => ({
    onLoadedMetadataRestore: () => {
      const audio = audioRef.current;
      const state = usePlayer.getState();
      if ((!audio && !adapterRef?.current) || !state.currentSong) return;
      metadataRef.current = { songId: state.currentSong.id, queueIndex: state.queueIndex, playSession: state.playSession };
      const pending = pendingSeekRef.current;
      pendingSeekRef.current = null;
      if (pending) helpers.applySeekNow(pending);
    },
    onTimeUpdatePosition: (positionSec: number) => {
      const state = usePlayer.getState();
      const songId = state.currentSong?.id;
      if (!songId) return;
      const posMs = positionToMs(positionSec);
      lastPosRef.current = { songId, positionMs: posMs };
      if (!helpers.canTrack() || state.status !== 'playing') return;
      const lastWrite = lastBookmarkWriteRef.current;
      const sameSong = lastWrite && lastWrite.songId === songId ? lastWrite : null;
      if (shouldWriteBookmarkThrottled(posMs, sameSong?.positionMs ?? null, Date.now(), sameSong?.atMs ?? null)) {
        helpers.writeBookmark(songId, posMs, false);
      }
    },
    cancelPendingSeek: () => {
      userSeekVersionRef.current += 1;
      pendingSeekRef.current = null;
    },
  }), [audioRef, adapterRef, helpers]);
}
