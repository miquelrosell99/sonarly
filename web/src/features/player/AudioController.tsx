import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { api } from '../../lib/api.js';
import { getShareToken, withShareToken } from '../../lib/shareToken.js';
import { streamUrl, tabClientId } from '../../lib/streamUrl.js';
import { useNotification } from '../../contexts/NotificationContext.js';
import { usePlayer, getNextSong } from '../../stores/playerStore.js';
import { useAutoDj } from '../../hooks/useAutoDj.js';
import { useSleepTimer, SLEEP_TIMER_ENDED_MESSAGE } from '../../hooks/useSleepTimer.js';
import { usePlaybackContinuity, type PlaybackPositionAdapter } from './usePlaybackContinuity.js';
import { replayGainLinear, type ReplayGainMode } from './replayGain.js';
import type {
  AudioContextLike,
  BoundaryHandoffInfo,
  GainNodeLike,
  WebAudioEngineCallbacks,
} from './webAudioEngine.js';

export interface AudioEngineHandle {
  loadAndPlay(songId: string, options?: { offsetSeconds?: number; autoplay?: boolean }): Promise<void>;
  setNextTarget(nextSongId: string | null, repeatOne?: boolean): void;
  play(): void;
  pause(): void;
  stop(): void;
  seek(seconds: number): void;
  getPosition(): number;
  getDuration(): number;
  getActiveSongId(): string | null;
  isPlaying(): boolean;
  setVolume(volume: number): void;
  setReplayGain(factor: number): void;
  resumeContext(): void;
  getAudioContext(): AudioContextLike | null;
  getUserVolumeGain(): GainNodeLike | null;
  getCurrentEndCtxTime(): number | null;
  getScheduledNextInfo(): { songId: string; startCtxTime: number; endCtxTime: number } | null;
  dispose(): void;
}

export interface AudioEngineFactoryArgs {
  callbacks: WebAudioEngineCallbacks;
  initialVolume: number;
}

export type AudioEngineFactory = (
  args: AudioEngineFactoryArgs,
) => AudioEngineHandle | Promise<AudioEngineHandle>;

interface MediaSourceLike {
  connect(target: unknown): unknown;
}

interface AudioGainGraph {
  ctx: AudioContextLike;
  source: MediaSourceLike;
  gain: GainNodeLike;
}

interface SourceRecord {
  songId: string | null;
  url: string | null;
}

// One MediaElementAudioSourceNode per <audio> element per page lifetime.
const fallbackGraphs = new WeakMap<HTMLAudioElement, AudioGainGraph>();
const sourceRecords = new WeakMap<HTMLAudioElement, SourceRecord>();

function getSourceRecord(audio: HTMLAudioElement): SourceRecord {
  let record = sourceRecords.get(audio);
  if (!record) {
    record = { songId: null, url: null };
    sourceRecords.set(audio, record);
  }
  return record;
}

function assignSource(audio: HTMLAudioElement, url: string, songId: string) {
  const record = getSourceRecord(audio);
  if (record.songId === songId && record.url === url && audio.getAttribute('src')) return;
  record.songId = songId;
  record.url = url;
  audio.src = url;
  audio.load();
}

function clearSource(audio: HTMLAudioElement) {
  const record = getSourceRecord(audio);
  record.songId = null;
  record.url = null;
  if (audio.getAttribute('src')) {
    audio.removeAttribute('src');
    audio.load();
  }
}

function createContextFromWindow(): AudioContextLike | null {
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor() as unknown as AudioContextLike;
  } catch {
    return null;
  }
}

function getOrCreateFallbackGraph(audio: HTMLAudioElement, preferredCtx: AudioContextLike | null): AudioGainGraph | null {
  const existing = fallbackGraphs.get(audio);
  if (existing) return existing;
  const ctx = preferredCtx ?? createContextFromWindow();
  if (!ctx?.createMediaElementSource) return null;
  try {
    const source = ctx.createMediaElementSource(audio);
    const gain = ctx.createGain();
    source.connect(gain);
    gain.connect(ctx.destination);
    const graph: AudioGainGraph = { ctx, source, gain };
    fallbackGraphs.set(audio, graph);
    return graph;
  } catch {
    return null;
  }
}

function currentSongSignatureSeed(): string | null {
  return usePlayer.getState().currentSong?.id ?? null;
}

function computeStoreNextTarget(): { songId: string | null; repeatOne?: boolean } {
  const s = usePlayer.getState();
  if (s.repeat === 'one') return { songId: s.currentSong?.id ?? null, repeatOne: true };
  const next = getNextSong(s);
  return { songId: next?.id ?? null, repeatOne: false };
}

export interface AudioControllerProps {
  userId?: string;
  replayGainMode?: ReplayGainMode;
  replayGainPreampDb?: number;
  engineFactory?: AudioEngineFactory;
  autoDjEnabled?: boolean;
}

const SCROBBLE_MIN_FRACTION = 0.5;
const SCROBBLE_MAX_SECONDS = 240;
const STALLED_ERROR_DELAY_MS = 15000;
const MAX_CONSECUTIVE_PLAY_ERRORS = 5;

export function AudioController({
  userId,
  replayGainMode = 'off',
  replayGainPreampDb = 0,
  engineFactory,
  autoDjEnabled = true,
}: AudioControllerProps = {}) {
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const adapterRef = useRef<PlaybackPositionAdapter | null>(null);
  const engineRef = useRef<AudioEngineHandle | null>(null);
  const userIdRef = useRef<string | undefined>(userId);
  userIdRef.current = userId;

  const [webAudioAvailable] = useState(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
    return Boolean(w.AudioContext ?? w.webkitAudioContext);
  });
  const [engineHandle, setEngineHandle] = useState<AudioEngineHandle | null>(null);
  const [playbackMode, setPlaybackModeState] = useState<'pending-engine' | 'engine' | 'element'>(
    webAudioAvailable ? 'pending-engine' : 'element',
  );
  const playbackModeRef = useRef<'pending-engine' | 'engine' | 'element'>(playbackMode);
  const setMode = useCallback((mode: 'pending-engine' | 'engine' | 'element') => {
    playbackModeRef.current = mode;
    setPlaybackModeState(mode);
  }, []);

  const lastScrobbledRef = useRef<string | null>(null);
  const stalledTimerRef = useRef<number | null>(null);
  const consecutivePlayErrorsRef = useRef(0);
  const engineTrackRef = useRef<{ songId: string | null; playSession: number }>({ songId: null, playSession: -1 });
  const keepElementModeOnceRef = useRef(false);
  const lastTrackSignatureRef = useRef<{ songId: string | null; playSession: number }>({
    songId: currentSongSignatureSeed(),
    playSession: usePlayer.getState().playSession,
  });
  const { notify } = useNotification();
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const setFallbackRef = useCallback((el: HTMLAudioElement | null) => {
    fallbackAudioRef.current = el;
    audioRef.current = el;
  }, []);

  const currentSong = usePlayer((state) => state.currentSong);
  const status = usePlayer((state) => state.status);
  const volume = usePlayer((state) => state.volume);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const queue = usePlayer((state) => state.queue);
  const queueIndex = usePlayer((state) => state.queueIndex);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const shuffledIndices = usePlayer((state) => state.shuffledIndices);
  const playSession = usePlayer((state) => state.playSession);

  const play = usePlayer((state) => state.play);
  const setStatus = usePlayer((state) => state.setStatus);
  const setDuration = usePlayer((state) => state.setDuration);
  const setCurrentTime = usePlayer((state) => state.setCurrentTime);

  useAutoDj(autoDjEnabled);
  useSleepTimer();
  const continuity = usePlaybackContinuity(userId, audioRef, adapterRef);
  const continuityRef = useRef(continuity);
  continuityRef.current = continuity;

  const clearStalledTimer = useCallback(() => {
    if (stalledTimerRef.current !== null) {
      window.clearTimeout(stalledTimerRef.current);
      stalledTimerRef.current = null;
    }
  }, []);

  const scrobble = useCallback((songId: string, listenedSeconds?: number, trackDuration?: number) => {
    if (songId === lastScrobbledRef.current) return;
    const body: Record<string, unknown> = { client: 'web', source: 'web' };
    if (listenedSeconds !== undefined && trackDuration && trackDuration > 0) {
      body.durationListened = Math.max(0, Math.round(listenedSeconds));
      body.completion = Math.min(100, Math.max(0, Math.round((listenedSeconds / trackDuration) * 100)));
    }
    api(`/songs/${songId}/scrobble`, { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
    lastScrobbledRef.current = songId;
  }, []);

  const reportAudibleNowPlaying = useCallback((songId: string) => {
    if (!userIdRef.current || getShareToken()) return;
    api(`/me/now-playing?c=${encodeURIComponent(tabClientId())}`, {
      method: 'POST',
      body: JSON.stringify({ songId }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const handlePlayError = useCallback((err: unknown) => {
    if (err instanceof DOMException) {
      if (err.name === 'AbortError') return;
      if (err.name === 'NotAllowedError') {
        setStatus('paused');
        notifyRef.current('Press play to start playback', 'info');
        return;
      }
    }
    setStatus('error');
  }, [setStatus]);

  const armStalledTimer = useCallback(() => {
    clearStalledTimer();
    stalledTimerRef.current = window.setTimeout(() => {
      stalledTimerRef.current = null;
      setStatus('error');
      notifyRef.current('Playback stalled — check your connection', 'error');
    }, STALLED_ERROR_DELAY_MS);
  }, [clearStalledTimer, setStatus]);

  const handleSleepTimerAfterBoundary = useCallback(() => {
    const after = usePlayer.getState();
    if (after.sleepTimer.mode !== 'endOfTrack') return;
    engineRef.current?.pause();
    if (after.status === 'playing') after.pause();
    after.clearSleepTimer();
    notifyRef.current(SLEEP_TIMER_ENDED_MESSAGE, 'info');
  }, []);

  const advanceStoreForEngineTarget = useCallback((
    nextSongId: string,
    positionSeconds: number,
    nextDuration: number,
    isRepeatOne: boolean,
  ) => {
    const st = usePlayer.getState();
    if (isRepeatOne && st.repeat === 'one') {
      st.onEnded();
    } else if (getNextSong(st)?.id === nextSongId) {
      st.next();
    } else {
      const idx = st.queue.findIndex((song) => song.id === nextSongId);
      if (idx < 0) return false;
      const song = st.queue[idx];
      usePlayer.setState({
        queueIndex: idx,
        currentSong: song,
        status: 'playing',
        currentTime: positionSeconds,
        duration: nextDuration || song.duration || 0,
      });
    }
    if (nextDuration > 0) setDuration(nextDuration);
    setCurrentTime(positionSeconds);
    return true;
  }, [setCurrentTime, setDuration]);

  const callbacksRef = useRef<WebAudioEngineCallbacks>({});
  callbacksRef.current = {
    onAudibleTrackStart: (songId) => {
      clearStalledTimer();
      consecutivePlayErrorsRef.current = 0;
      reportAudibleNowPlaying(songId);
    },
    onPosition: (songId, positionSeconds) => {
      const st = usePlayer.getState();
      const song = st.currentSong;
      if (!song || song.id !== songId) return;
      clearStalledTimer();
      setCurrentTime(positionSeconds);
      continuityRef.current.onTimeUpdatePosition(positionSeconds);

      if (lastScrobbledRef.current !== song.id) {
        const trackDuration = engineRef.current?.getDuration() || st.duration || song.duration || 0;
        if (trackDuration > 0) {
          const threshold = Math.min(trackDuration * SCROBBLE_MIN_FRACTION, SCROBBLE_MAX_SECONDS);
          if (positionSeconds >= threshold) {
            scrobble(song.id, positionSeconds, trackDuration);
          }
        }
      }
    },
    onBufferReady: (songId, durationSeconds) => {
      const st = usePlayer.getState();
      if (st.currentSong?.id !== songId) return;
      clearStalledTimer();
      consecutivePlayErrorsRef.current = 0;
      setDuration(durationSeconds);
      continuityRef.current.onLoadedMetadataRestore();
    },
    onBoundaryHandoff: (info: BoundaryHandoffInfo) => {
      clearStalledTimer();
      scrobble(info.outgoingSongId, info.outgoingDurationSeconds, info.outgoingDurationSeconds);
      lastScrobbledRef.current = null;
      if (advanceStoreForEngineTarget(info.nextSongId, info.positionSeconds, info.nextDurationSeconds, info.isRepeatOne)) {
        handleSleepTimerAfterBoundary();
      }
    },
    onQueueEnd: (info) => {
      clearStalledTimer();
      scrobble(info.songId, info.durationSeconds, info.durationSeconds);
      lastScrobbledRef.current = null;
      setCurrentTime(info.durationSeconds);
      usePlayer.getState().onEnded();
      handleSleepTimerAfterBoundary();
    },
    onCurrentTrackUnavailable: (songId) => {
      if (usePlayer.getState().currentSong?.id !== songId) return;
      engineRef.current?.stop();
      keepElementModeOnceRef.current = true;
      setMode('element');
    },
    onNextTrackUnavailable: (info) => {
      clearStalledTimer();
      engineRef.current?.stop();
      keepElementModeOnceRef.current = true;
      setMode('element');
      scrobble(info.outgoingSongId, info.outgoingDurationSeconds, info.outgoingDurationSeconds);
      lastScrobbledRef.current = null;
      if (advanceStoreForEngineTarget(info.nextSongId, 0, 0, false)) {
        handleSleepTimerAfterBoundary();
      } else {
        keepElementModeOnceRef.current = false;
      }
    },
  };

  const stableEngineCallbacks = useMemo<WebAudioEngineCallbacks>(() => ({
    onAudibleTrackStart: (id) => callbacksRef.current.onAudibleTrackStart?.(id),
    onPosition: (id, pos) => callbacksRef.current.onPosition?.(id, pos),
    onBufferReady: (id, dur) => callbacksRef.current.onBufferReady?.(id, dur),
    onBoundaryHandoff: (info) => callbacksRef.current.onBoundaryHandoff?.(info),
    onQueueEnd: (info) => callbacksRef.current.onQueueEnd?.(info),
    onCurrentTrackUnavailable: (id) => callbacksRef.current.onCurrentTrackUnavailable?.(id),
    onNextTrackUnavailable: (info) => callbacksRef.current.onNextTrackUnavailable?.(info),
  }), []);

  const engineAdapter = useMemo<PlaybackPositionAdapter>(() => ({
    getDuration: () => engineRef.current?.getDuration() || usePlayer.getState().duration || 0,
    setPosition: (seconds) => engineRef.current?.seek(seconds),
  }), []);
  adapterRef.current = playbackMode === 'engine' && engineHandle ? engineAdapter : null;

  // Mount/unmount engine lifecycle. Engine code is dynamically imported in the
  // default factory so the heavy scheduler lives in a lazy async chunk.
  useEffect(() => {
    if (!webAudioAvailable) {
      setMode('element');
      return;
    }
    let disposed = false;
    let localHandle: AudioEngineHandle | null = null;
    const createEngine: AudioEngineFactory = engineFactory ?? (async ({ callbacks, initialVolume }) => {
      const { WebAudioEngine } = await import('./webAudioEngine.js');
      return new WebAudioEngine({
        callbacks,
        initialVolume,
        getNextTarget: computeStoreNextTarget,
      });
    });

    Promise.resolve()
      .then(() => createEngine({
        callbacks: stableEngineCallbacks,
        initialVolume: usePlayer.getState().volume,
      }))
      .then((handle) => {
        if (disposed) {
          handle.dispose();
          return;
        }
        localHandle = handle;
        engineRef.current = handle;
        handle.setVolume(usePlayer.getState().volume);
        setEngineHandle(handle);
        setMode('engine');
      })
      .catch(() => {
        if (!disposed) {
          engineRef.current = null;
          setEngineHandle(null);
          setMode('element');
        }
      });

    return () => {
      disposed = true;
      if (localHandle) {
        if (engineRef.current === localHandle) engineRef.current = null;
        localHandle.dispose();
        localHandle = null;
      }
      const audio = fallbackAudioRef.current;
      if (audio) audio.pause();
      clearStalledTimer();
    };
  }, [webAudioAvailable, engineFactory, stableEngineCallbacks, clearStalledTimer, setMode]);

  // Track changes: load on engine unless engine itself already advanced here.
  useEffect(() => {
    const prevSignature = lastTrackSignatureRef.current;
    const trackSignatureChanged =
      prevSignature.songId !== (currentSong?.id ?? null) || prevSignature.playSession !== playSession;
    lastTrackSignatureRef.current = { songId: currentSong?.id ?? null, playSession };

    if (!currentSong) {
      keepElementModeOnceRef.current = false;
      engineRef.current?.stop();
      engineTrackRef.current = { songId: null, playSession: -1 };
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        clearSource(audio);
      }
      return;
    }

    const currentMode = playbackModeRef.current;
    if (currentMode === 'pending-engine') return;

    if (currentMode === 'element') {
      const audio = audioRef.current;
      if (!audio) return;
      const keepElement = keepElementModeOnceRef.current || !trackSignatureChanged;
      keepElementModeOnceRef.current = false;
      if (!keepElement && webAudioAvailable && engineRef.current) {
        // Manual track choice or playSession restart while in fallback.
        setMode('engine');
        return;
      }
      assignSource(audio, streamUrl(currentSong.id), currentSong.id);
      if (usePlayer.getState().status !== 'paused') {
        setStatus('loading');
        audio.play().catch(handlePlayError);
      }
      return;
    }

    const engine = engineHandle;
    if (!engine) return;
    if (engineTrackRef.current.songId === currentSong.id && engineTrackRef.current.playSession === playSession) {
      return;
    }
    // Engine handoff already advanced store to the song its clock is playing.
    if (engine.getActiveSongId() === currentSong.id && engineTrackRef.current.songId !== null) {
      engineTrackRef.current = { songId: currentSong.id, playSession };
      return;
    }

    engineTrackRef.current = { songId: currentSong.id, playSession };
    const st = usePlayer.getState();
    void engine.loadAndPlay(currentSong.id, {
      offsetSeconds: st.currentTime,
      autoplay: st.status !== 'paused',
    });
  }, [playbackMode, engineHandle, currentSong?.id, playSession, webAudioAvailable, handlePlayError, setStatus]);

  // Reconcile next-track prefetch/handoff target when queue/repeat/shuffle changes.
  useEffect(() => {
    if (!engineHandle || playbackMode !== 'engine') return;
    if (!currentSong) {
      engineHandle.setNextTarget(null, false);
      return;
    }
    const next = computeStoreNextTarget();
    engineHandle.setNextTarget(next.songId, Boolean(next.repeatOne));
  }, [engineHandle, playbackMode, currentSong?.id, queue, queueIndex, shuffle, repeat, shuffledIndices]);

  // Transport status sync.
  useEffect(() => {
    if (playbackMode === 'engine' && engineHandle) {
      if (status === 'playing') engineHandle.play();
      else if (status === 'paused') engineHandle.pause();
      return;
    }
    if (playbackMode !== 'element') return;
    const audio = audioRef.current;
    if (!audio) return;
    if (status === 'playing') {
      audio.play().catch(handlePlayError);
    } else if (status === 'paused') {
      clearStalledTimer();
      audio.pause();
    }
  }, [status, playbackMode, engineHandle, handlePlayError, clearStalledTimer]);

  // Pause <audio> whenever leaving element mode or on unmount cleanup.
  useEffect(() => {
    if (playbackMode === 'element') return;
    const audio = audioRef.current;
    if (audio && (audio.getAttribute('src') || !audio.paused)) {
      audio.pause();
      clearSource(audio);
    }
  }, [playbackMode]);

  useEffect(() => {
    lastScrobbledRef.current = null;
    clearStalledTimer();
  }, [currentSong?.id, playSession, clearStalledTimer]);

  // External store seek sync (slider, Media Session, lyrics, transport).
  useEffect(() => {
    if (!currentSong) return;
    if (playbackMode === 'engine' && engineHandle) {
      if (engineHandle.getActiveSongId() !== currentSong.id) return;
      if (Math.abs(engineHandle.getPosition() - currentTime) > 0.2) {
        continuity.cancelPendingSeek();
        engineHandle.seek(currentTime);
      }
      return;
    }
    if (playbackMode !== 'element') return;
    const audio = audioRef.current;
    if (!audio) return;
    if (Math.abs(audio.currentTime - currentTime) > 0.1) {
      continuity.cancelPendingSeek();
      audio.currentTime = currentTime;
      if (status === 'playing' && audio.paused) {
        audio.play().catch(handlePlayError);
      }
    }
  }, [currentTime, currentSong?.id, status, playbackMode, engineHandle, continuity, handlePlayError]);

  const replayFactor = replayGainLinear(
    currentSong?.replayGain,
    currentSong?.replayGainAlbum,
    replayGainMode,
    replayGainPreampDb,
  );

  // Engine gains: ReplayGain node and user-volume/mute node stay independent.
  useEffect(() => {
    if (!engineHandle) return;
    engineHandle.setReplayGain(replayFactor);
  }, [engineHandle, replayFactor, currentSong?.id]);

  useEffect(() => {
    engineHandle?.setVolume(volume);
  }, [engineHandle, volume]);

  useEffect(() => {
    if (!engineHandle || status !== 'playing') return;
    engineHandle.resumeContext();
  }, [engineHandle, status]);

  // Progressive <audio> fallback ReplayGain + volume. Only attach a
  // MediaElementSource graph when the <audio> fallback is active so engine
  // playback never allocates an extra AudioContext or media source node.
  useEffect(() => {
    const el = fallbackAudioRef.current;
    if (!el) return;
    const active = replayGainMode === 'track' || replayGainMode === 'album';
    if (playbackMode !== 'element' && !fallbackGraphs.has(el)) {
      el.volume = volume;
      return;
    }
    const preferredCtx = engineRef.current?.getAudioContext() ?? null;
    if (active || fallbackGraphs.has(el)) {
      const graph = getOrCreateFallbackGraph(el, preferredCtx);
      if (graph) {
        graph.gain.gain.value = active ? replayFactor : 1;
        el.volume = volume;
        if (status === 'playing' && graph.ctx.state === 'suspended') {
          void graph.ctx.resume().catch(() => {});
        }
        return;
      }
    }
    const fallbackVolume = active ? volume * replayFactor : volume;
    el.volume = Math.min(1, Math.max(0, fallbackVolume));
  }, [replayFactor, replayGainMode, volume, status, currentSong?.id, playbackMode]);

  // Dev-only inspection hook for live Web Audio verification probes.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__sonarlyPlayerDebug = {
      getEngineContext: () => engineRef.current?.getAudioContext() ?? null,
      getUserVolumeGain: () => engineRef.current?.getUserVolumeGain() ?? null,
      getPosition: () => engineRef.current?.getPosition() ?? 0,
      getActiveSongId: () => engineRef.current?.getActiveSongId() ?? null,
      getCurrentEndCtxTime: () => engineRef.current?.getCurrentEndCtxTime() ?? null,
      getScheduledNext: () => engineRef.current?.getScheduledNextInfo() ?? null,
      getPlaybackMode: () => playbackMode,
    };
  }, [playbackMode, engineHandle]);

  // Media Session: hardware/OS media keys drive the player store.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const mediaSession = navigator.mediaSession;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => usePlayer.getState().play()],
      ['pause', () => usePlayer.getState().pause()],
      ['previoustrack', () => usePlayer.getState().previous()],
      ['nexttrack', () => usePlayer.getState().next()],
      ['seekto', (details) => {
        if (details.seekTime !== undefined) usePlayer.getState().seek(details.seekTime);
      }],
      ['seekbackward', () => {
        const s = usePlayer.getState();
        s.seek(Math.max(0, s.currentTime - 10));
      }],
      ['seekforward', () => {
        const s = usePlayer.getState();
        s.seek(Math.min(s.duration || s.currentTime + 10, s.currentTime + 10));
      }],
    ];
    for (const [action, handler] of handlers) {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Action not supported by this browser.
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore.
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    if (!currentSong) {
      navigator.mediaSession.metadata = null;
      return;
    }
    const coverId = currentSong.albumCoverArt ?? currentSong.coverArt;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentSong.title,
      artist: currentSong.artistName || 'Unknown artist',
      album: currentSong.albumName || '',
      artwork: coverId ? [{ src: withShareToken(`/api/cover-art/${coverId}`, 'share'), sizes: '512x512' }] : [],
    });
  }, [currentSong?.id]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = status === 'playing' ? 'playing' : 'paused';
  }, [status]);

  const positionSecond = Math.floor(currentTime);
  useEffect(() => {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    if (!duration || !Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        position: Math.min(currentTime, duration),
        playbackRate: 1,
      });
    } catch {
      // Invalid position state (e.g. position beyond duration) — ignore.
    }
  }, [positionSecond, duration]);

  useEffect(() => {
    return () => {
      if (stalledTimerRef.current !== null) {
        window.clearTimeout(stalledTimerRef.current);
      }
      const audio = fallbackAudioRef.current;
      if (audio) audio.pause();
    };
  }, []);

  const resumeFallbackGraph = () => {
    const audio = audioRef.current;
    const graph = audio ? fallbackGraphs.get(audio) : undefined;
    if (graph && graph.ctx.state === 'suspended') {
      void graph.ctx.resume().catch(() => {});
    }
  };

  const handlePlay = () => {
    if (playbackMode !== 'element') return;
    clearStalledTimer();
    consecutivePlayErrorsRef.current = 0;
    resumeFallbackGraph();
    play();
  };

  const handlePlaying = () => {
    if (playbackMode !== 'element') return;
    clearStalledTimer();
    consecutivePlayErrorsRef.current = 0;
    resumeFallbackGraph();
    play();
  };

  const handlePause = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (playbackMode !== 'element') return;
    clearStalledTimer();
    if (usePlayer.getState().status === 'playing' && event.currentTarget.paused) {
      usePlayer.getState().pause();
    }
  };

  const handleWaiting = () => {
    if (playbackMode !== 'element') return;
    const currentStatus = usePlayer.getState().status;
    if (currentStatus === 'playing') {
      setStatus('loading');
      armStalledTimer();
    } else if (currentStatus === 'loading') {
      armStalledTimer();
    }
  };

  const handleLoadedMetadata = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (playbackMode !== 'element') return;
    const audio = event.currentTarget;
    setDuration(audio.duration || 0);
    continuity.onLoadedMetadataRestore();
  };

  const handleTimeUpdate = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (playbackMode !== 'element') return;
    const audio = event.currentTarget;
    clearStalledTimer();
    setCurrentTime(audio.currentTime);
    continuity.onTimeUpdatePosition(audio.currentTime);

    const song = usePlayer.getState().currentSong;
    if (!song || lastScrobbledRef.current === song.id) return;
    const trackDuration = audio.duration || song.duration || 0;
    if (trackDuration <= 0) return;
    const threshold = Math.min(trackDuration * SCROBBLE_MIN_FRACTION, SCROBBLE_MAX_SECONDS);
    if (audio.currentTime >= threshold) {
      scrobble(song.id, audio.currentTime, trackDuration);
    }
  };

  const handleEnded = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (playbackMode !== 'element') return;
    const outgoingEl = event.currentTarget;
    clearStalledTimer();
    const state = usePlayer.getState();
    const outgoing = state.currentSong;
    if (outgoing) {
      const trackDuration = outgoingEl.duration || outgoing.duration || 0;
      scrobble(outgoing.id, trackDuration, trackDuration);
    }

    if (state.repeat === 'one') {
      lastScrobbledRef.current = null;
      if (outgoingEl.currentTime !== 0) outgoingEl.currentTime = 0;
      state.onEnded();
      outgoingEl.play().catch(handlePlayError);
    } else {
      keepElementModeOnceRef.current = true;
      lastScrobbledRef.current = null;
      state.onEnded();
    }
    handleSleepTimerAfterBoundary();
  };

  const handleError = () => {
    if (playbackMode !== 'element') return;
    clearStalledTimer();
    consecutivePlayErrorsRef.current += 1;
    const state = usePlayer.getState();
    const hasNext = getNextSong({
      queue: state.queue,
      queueIndex: state.queueIndex,
      shuffle: state.shuffle,
      repeat: state.repeat,
      shuffledIndices: state.shuffledIndices,
    }) !== null;
    if (hasNext && consecutivePlayErrorsRef.current < MAX_CONSECUTIVE_PLAY_ERRORS) {
      keepElementModeOnceRef.current = true;
      state.next();
      notify('Skipped a track that could not be played', 'info');
      return;
    }
    consecutivePlayErrorsRef.current = 0;
    setStatus('error');
    notify('Could not play track', 'error');
  };

  return (
    <audio
      ref={setFallbackRef}
      preload="auto"
      onLoadedMetadata={handleLoadedMetadata}
      onTimeUpdate={handleTimeUpdate}
      onEnded={handleEnded}
      onPlay={handlePlay}
      onPlaying={handlePlaying}
      onPause={handlePause}
      onWaiting={handleWaiting}
      onStalled={handleWaiting}
      onError={handleError}
      className="hidden"
      aria-hidden="true"
    />
  );
}
