import { useEffect, useRef } from 'react';
import { api } from '../../lib/api.js';
import { withShareToken } from '../../lib/shareToken.js';
import { streamUrl } from '../../lib/streamUrl.js';
import { useNotification } from '../../contexts/NotificationContext.js';
import { usePlayer, getNextSong } from '../../stores/playerStore.js';
import { useAutoDj } from '../../hooks/useAutoDj.js';
import { useSleepTimer, SLEEP_TIMER_ENDED_MESSAGE } from '../../hooks/useSleepTimer.js';
import { usePlaybackContinuity } from './usePlaybackContinuity.js';
import { replayGainLinear, type ReplayGainMode } from './replayGain.js';

interface AudioGainGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
}

// One MediaElementAudioSourceNode per <audio> element per page lifetime.
// Kept in a WeakMap so StrictMode/HMR remounts reuse the live graph instead of
// calling createMediaElementSource twice or closing the context under playback.
const audioGraphs = new WeakMap<HTMLMediaElement, AudioGainGraph>();

function getOrCreateAudioGraph(audio: HTMLAudioElement): AudioGainGraph | null {
  const existing = audioGraphs.get(audio);
  if (existing) return existing;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    const source = ctx.createMediaElementSource(audio);
    const gain = ctx.createGain();
    source.connect(gain);
    gain.connect(ctx.destination);
    const graph = { ctx, source, gain };
    audioGraphs.set(audio, graph);
    return graph;
  } catch {
    return null;
  }
}

export interface AudioControllerProps {
  userId?: string;
  replayGainMode?: ReplayGainMode;
  replayGainPreampDb?: number;
}

// Subsonic-style scrobble rule: 50% of the track or 4 minutes, whichever
// comes first.
const SCROBBLE_MIN_FRACTION = 0.5;
const SCROBBLE_MAX_SECONDS = 240;
// How long playback may stall before surfacing an error.
const STALLED_ERROR_DELAY_MS = 15000;
// Start buffering the next track when this much of the current one remains.
const PRELOAD_REMAINING_SECONDS = 30;
// A track whose stream fails (vanished file, duplicate deactivated
// mid-session) is skipped rather than dead-stopping the queue; the bound
// keeps an all-dead queue or an unreachable server from skipping forever.
const MAX_CONSECUTIVE_PLAY_ERRORS = 5;

export function AudioController({ userId, replayGainMode = 'off', replayGainPreampDb = 0 }: AudioControllerProps = {}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const preloadRef = useRef<HTMLAudioElement>(null);
  const preloadedUrlRef = useRef<string | null>(null);
  const lastScrobbledRef = useRef<string | null>(null);
  const stalledTimerRef = useRef<number | null>(null);
  const consecutivePlayErrorsRef = useRef(0);
  const { notify } = useNotification();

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
  const onEnded = usePlayer((state) => state.onEnded);

  useAutoDj();
  useSleepTimer();
  const continuity = usePlaybackContinuity(userId, audioRef);

  const clearStalledTimer = () => {
    if (stalledTimerRef.current !== null) {
      window.clearTimeout(stalledTimerRef.current);
      stalledTimerRef.current = null;
    }
  };

  const handlePlayError = (err: unknown) => {
    if (err instanceof DOMException) {
      // Rapid track skips abort pending play() calls; that is expected.
      if (err.name === 'AbortError') return;
      // Autoplay was blocked; wait for a user gesture instead of erroring.
      if (err.name === 'NotAllowedError') {
        setStatus('paused');
        notify('Press play to start playback', 'info');
        return;
      }
    }
    setStatus('error');
  };

  useEffect(() => {
    lastScrobbledRef.current = null;
    clearStalledTimer();
    const audio = audioRef.current;
    if (!audio) return;

    if (currentSong) {
      audio.src = streamUrl(currentSong.id);
      audio.load();
      // A queue restored in paused state (cross-device sync) stays paused;
      // its pending position seek is still applied on loadedmetadata.
      if (usePlayer.getState().status !== 'paused') {
        setStatus('loading');
        audio.play().catch(handlePlayError);
      }
    } else {
      audio.removeAttribute('src');
      audio.load();
    }
  }, [currentSong?.id]);

  // A new play session (user restarted playback, possibly the same song)
  // re-arms scrobbling; the song-change reset above only fires when the id
  // changes, so same-song replays would otherwise never scrobble again.
  useEffect(() => {
    lastScrobbledRef.current = null;
  }, [playSession]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (status === 'playing') {
      audio.play().catch(handlePlayError);
    } else if (status === 'paused') {
      // Pausing cancels a stall in progress; a buffering pause must not
      // surface "Playback stalled" 15s later.
      clearStalledTimer();
      audio.pause();
    }
  }, [status]);

  // Single-application ReplayGain: web stream URLs NEVER pass the server's
  // `replayGain` ffmpeg-filter param, so GainNode (applied downstream of the
  // element decoder for BOTH direct and transcoded streams) is the only gain
  // stage. audio.volume stays the user slider/mute multiplier; fallback to
  // element volume scaling only when Web Audio is unavailable (e.g. jsdom).
  const replayFactor = replayGainLinear(
    currentSong?.replayGain,
    currentSong?.replayGainAlbum,
    replayGainMode,
    replayGainPreampDb,
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const active = replayGainMode === 'track' || replayGainMode === 'album';
    if (active || audioGraphs.has(audio)) {
      const graph = getOrCreateAudioGraph(audio);
      if (graph) {
        graph.gain.gain.value = active ? replayFactor : 1;
        audio.volume = volume;
        if (status === 'playing' && graph.ctx.state === 'suspended') {
          graph.ctx.resume().catch(() => {});
        }
        return;
      }
    }

    const fallbackVolume = active ? volume * replayFactor : volume;
    audio.volume = Math.min(1, Math.max(0, fallbackVolume));
  }, [replayFactor, replayGainMode, volume, status, currentSong?.id]);

  // Preload/cache warming: when the current track is almost over, buffer the
  // next queue item on a hidden second audio element with `preload=1` so the
  // server neither records now-playing nor transcodes it. The main element
  // still reloads `src` after `ended` (cache warming, not true gapless).
  useEffect(() => {
    const preloader = preloadRef.current;
    if (!preloader) return;

    const trackDuration = duration || currentSong?.duration || 0;
    const remaining = trackDuration - currentTime;
    let url: string | null = null;
    if (currentSong && trackDuration > 0 && remaining <= PRELOAD_REMAINING_SECONDS) {
      const nextSong = getNextSong({ queue, queueIndex, shuffle, repeat, shuffledIndices });
      if (nextSong) {
        url = streamUrl(nextSong.id, { preload: true });
      }
    }

    if (url === preloadedUrlRef.current) return;
    preloadedUrlRef.current = url;
    if (url) {
      preloader.src = url;
    } else {
      preloader.removeAttribute('src');
    }
    // load() starts the fetch for a new src and aborts it when src was removed.
    preloader.load();
  }, [currentTime, duration, currentSong?.id, queue, queueIndex, shuffle, repeat, shuffledIndices]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;
    if (Math.abs(audio.currentTime - currentTime) > 0.1) {
      // External store seek (slider/Media Session/lyrics): user seek wins over
      // any not-yet-applied restore seek. Programmatic restore sets audio and
      // store together on loadedmetadata, so it never enters this branch.
      continuity.cancelPendingSeek();
      audio.currentTime = currentTime;
      if (status === 'playing' && audio.paused) {
        audio.play().catch(handlePlayError);
      }
    }
  }, [currentTime, currentSong?.id, status]);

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
    // The cover-art route reads the share token under `share` (the playback
    // media convention), unlike the playlist endpoints' `shareToken`.
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentSong.title,
      artist: currentSong.artistName || 'Unknown artist',
      album: currentSong.albumName || '',
      artwork: coverId ? [{ src: withShareToken(`/api/cover-art/${coverId}`, 'share'), sizes: '512x512' }] : [],
    });
  }, [currentSong?.id]);

  // Lock-screen/notification playback state + progress bar.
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
    };
  }, []);

  const armStalledTimer = () => {
    clearStalledTimer();
    stalledTimerRef.current = window.setTimeout(() => {
      stalledTimerRef.current = null;
      setStatus('error');
      notify('Playback stalled — check your connection', 'error');
    }, STALLED_ERROR_DELAY_MS);
  };

  const resumeAudioGraph = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const graph = audioGraphs.get(audio);
    if (graph && graph.ctx.state === 'suspended') {
      graph.ctx.resume().catch(() => {});
    }
  };

  const handlePlay = () => {
    clearStalledTimer();
    consecutivePlayErrorsRef.current = 0;
    resumeAudioGraph();
    play();
  };

  const handlePlaying = () => {
    clearStalledTimer();
    consecutivePlayErrorsRef.current = 0;
    resumeAudioGraph();
    play();
  };

  // Element-initiated pauses (OS audio interruptions, some headphone
  // disconnects) never go through the store; sync the store and Media
  // Session back to 'paused' when they happen mid-playback.
  const handlePause = () => {
    clearStalledTimer();
    if (usePlayer.getState().status === 'playing' && audioRef.current?.paused) {
      usePlayer.getState().pause();
    }
  };

  const handleWaiting = () => {
    const currentStatus = usePlayer.getState().status;
    if (currentStatus === 'playing') {
      setStatus('loading');
      armStalledTimer();
    } else if (currentStatus === 'loading') {
      armStalledTimer();
    }
  };

  const handleLoadedMetadata = () => {
    const audio = audioRef.current;
    if (audio) {
      setDuration(audio.duration || 0);
    }
    continuity.onLoadedMetadataRestore();
  };

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    // Progress means playback is healthy; cancel any pending stall error.
    clearStalledTimer();
    setCurrentTime(audio.currentTime);
    continuity.onTimeUpdatePosition(audio.currentTime);

    if (!currentSong || lastScrobbledRef.current === currentSong.id) return;
    const duration = audio.duration || currentSong.duration || 0;
    if (duration <= 0) return;
    const threshold = Math.min(duration * SCROBBLE_MIN_FRACTION, SCROBBLE_MAX_SECONDS);
    if (audio.currentTime >= threshold) {
      scrobble(currentSong.id, audio.currentTime, duration);
    }
  };

  const scrobble = (songId: string, listenedSeconds?: number, trackDuration?: number) => {
    if (songId === lastScrobbledRef.current) return;
    const body: Record<string, unknown> = { client: 'web', source: 'web' };
    if (listenedSeconds !== undefined && trackDuration && trackDuration > 0) {
      body.durationListened = Math.max(0, Math.round(listenedSeconds));
      // Both servers store completion on a 0–100 scale and clamp server-side;
      // send the percentage (not a 0–1 fraction) and clamp here as well.
      body.completion = Math.min(100, Math.max(0, Math.round((listenedSeconds / trackDuration) * 100)));
    }
    api(`/songs/${songId}/scrobble`, { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
    lastScrobbledRef.current = songId;
  };

  const handleEnded = () => {
    clearStalledTimer();
    if (currentSong) {
      const duration = audioRef.current?.duration || currentSong.duration || 0;
      scrobble(currentSong.id, duration, duration);
    }
    // Repeat-one replays the same song id, so the song-change effect never
    // resets the scrobble guard; reset it here or replays never scrobble.
    if (usePlayer.getState().repeat === 'one') {
      lastScrobbledRef.current = null;
    }
    onEnded();
    // Sleep timer "end of track": the current song has finished and the
    // store has advanced; stop playback here instead of playing on.
    const afterAdvance = usePlayer.getState();
    if (afterAdvance.sleepTimer.mode === 'endOfTrack') {
      if (afterAdvance.status === 'playing') {
        afterAdvance.pause();
      }
      afterAdvance.clearSleepTimer();
      notify(SLEEP_TIMER_ENDED_MESSAGE, 'info');
    }
  };

  const handleError = () => {
    clearStalledTimer();
    // The stream endpoint answers unplayable tracks (inactive duplicates,
    // vanished files) with a JSON error envelope the element surfaces as a
    // load failure. Skip ahead instead of dead-stopping the queue; give up
    // after a bounded run and when there is no next track to try.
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
      state.next();
      notify('Skipped a track that could not be played', 'info');
      return;
    }
    consecutivePlayErrorsRef.current = 0;
    setStatus('error');
    notify('Could not play track', 'error');
  };

  return (
    <>
      <audio
        ref={audioRef}
        preload="metadata"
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
      />
      {/* Gapless aid: hidden preloader for the next track; never plays. */}
      <audio ref={preloadRef} preload="auto" aria-hidden="true" className="hidden" />
    </>
  );
}
