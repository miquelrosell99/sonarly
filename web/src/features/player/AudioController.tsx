import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { api } from '../../lib/api.js';
import { getShareToken, withShareToken } from '../../lib/shareToken.js';
import { streamUrl, tabClientId } from '../../lib/streamUrl.js';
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

interface DeckRecord {
  songId: string | null;
  url: string | null;
  preload: boolean;
  error: boolean;
}

// One MediaElementAudioSourceNode per <audio> element per page lifetime.
// Kept in a WeakMap so StrictMode/HMR remounts reuse the live graph instead of
// calling createMediaElementSource twice. Both decks share one AudioContext
// per controller so switching active decks never drops the audio destination.
const audioGraphs = new WeakMap<HTMLAudioElement, AudioGainGraph>();
const deckRecords = new WeakMap<HTMLAudioElement, DeckRecord>();

function getDeckRecord(audio: HTMLAudioElement): DeckRecord {
  let record = deckRecords.get(audio);
  if (!record) {
    record = { songId: null, url: null, preload: false, error: false };
    deckRecords.set(audio, record);
  }
  return record;
}

function assignDeckSource(audio: HTMLAudioElement, url: string, songId: string, preload: boolean) {
  const record = getDeckRecord(audio);
  record.songId = songId;
  record.url = url;
  record.preload = preload;
  record.error = false;
  audio.src = url;
  audio.load();
}

function clearDeckSource(audio: HTMLAudioElement) {
  const record = getDeckRecord(audio);
  record.songId = null;
  record.url = null;
  record.preload = false;
  record.error = false;
  audio.removeAttribute('src');
  audio.load();
}

function getOrCreateAudioGraph(audio: HTMLAudioElement, contextRef: { current: AudioContext | null }): AudioGainGraph | null {
  const existing = audioGraphs.get(audio);
  if (existing) {
    if (!contextRef.current) contextRef.current = existing.ctx;
    return existing;
  }
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    const ctx = contextRef.current ?? new Ctor();
    contextRef.current = ctx;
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
// Pre-buffer the next track on the standby deck when this much remains (or
// immediately for shorter tracks). Kept in sync with useAutoDj's window.
const PRELOAD_REMAINING_SECONDS = 30;
// A track whose stream fails (vanished file, duplicate deactivated
// mid-session) is skipped rather than dead-stopping the queue; the bound
// keeps an all-dead queue or an unreachable server from skipping forever.
const MAX_CONSECUTIVE_PLAY_ERRORS = 5;

export function AudioController({ userId, replayGainMode = 'off', replayGainPreampDb = 0 }: AudioControllerProps = {}) {
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  // Always points at the currently audible deck; continuity hooks, seeking,
  // and Media Session read .current dynamically.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeDeck, setActiveDeck] = useState<'a' | 'b'>('a');
  const audioContextRef = useRef<AudioContext | null>(null);
  const lastHandoffRef = useRef<{ element: HTMLAudioElement; songId: string } | null>(null);
  const deferStandbyAfterHandoffRef = useRef<string | null>(null);
  const lastScrobbledRef = useRef<string | null>(null);
  const stalledTimerRef = useRef<number | null>(null);
  const consecutivePlayErrorsRef = useRef(0);
  const { notify } = useNotification();

  const setDeckARef = useCallback((el: HTMLAudioElement | null) => {
    deckARef.current = el;
    if (el && !audioRef.current) audioRef.current = el;
  }, []);

  const setDeckBRef = useCallback((el: HTMLAudioElement | null) => {
    deckBRef.current = el;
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
      const handoff = lastHandoffRef.current;
      const record = getDeckRecord(audio);
      if (handoff && handoff.element === audio && handoff.songId === currentSong.id && record.songId === currentSong.id && audio.getAttribute('src')) {
        // Gapless handoff already switched audioRef, started this pre-buffered
        // element synchronously, and zeroed its clock. Never touch src/load.
        lastHandoffRef.current = null;
        record.preload = false;
        record.error = false;
        return;
      }
      lastHandoffRef.current = null;
      record.preload = false;
      assignDeckSource(audio, streamUrl(currentSong.id), currentSong.id, false);
      // A queue restored in paused state (cross-device sync) stays paused;
      // its pending position seek is still applied on loadedmetadata.
      if (usePlayer.getState().status !== 'paused') {
        setStatus('loading');
        audio.play().catch(handlePlayError);
      }
    } else {
      lastHandoffRef.current = null;
      clearDeckSource(audio);
    }
    // Track id changes reload the active deck; gapless handoff sets
    // lastHandoffRef and skips src/load above.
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
  // stage. audio.volume stays the user slider multiplier; fallback to element
  // volume scaling only when Web Audio is unavailable. Both decks carry the
  // current gain and volume at all times so handoff has no loudness jump.
  const replayFactor = replayGainLinear(
    currentSong?.replayGain,
    currentSong?.replayGainAlbum,
    replayGainMode,
    replayGainPreampDb,
  );

  useEffect(() => {
    const active = replayGainMode === 'track' || replayGainMode === 'album';
    const muted = audioRef.current?.muted ?? false;
    for (const el of [deckARef.current, deckBRef.current]) {
      if (!el) continue;
      el.muted = muted;
      if (active || audioGraphs.has(el)) {
        const graph = getOrCreateAudioGraph(el, audioContextRef);
        if (graph) {
          graph.gain.gain.value = active ? replayFactor : 1;
          el.volume = volume;
          if (status === 'playing' && graph.ctx.state === 'suspended') {
            graph.ctx.resume().catch(() => {});
          }
          continue;
        }
      }
      const fallbackVolume = active ? volume * replayFactor : volume;
      el.volume = Math.min(1, Math.max(0, fallbackVolume));
    }
  }, [replayFactor, replayGainMode, volume, status, currentSong?.id, activeDeck]);

  // Standby deck buffering: load the exact shuffle/repeat-aware next track
  // with `preload=1` (direct original bytes, no RecordStream now-playing write,
  // no ffmpeg slot). Only touches the standby element when its target URL
  // changes — never reloads on currentTime ticks. A finished outgoing deck
  // that just became standby keeps its old src untouched until a new target
  // enters the preload window (or a stale speculative preload is cleared).
  useEffect(() => {
    if (deferStandbyAfterHandoffRef.current !== null) {
      if (deferStandbyAfterHandoffRef.current === currentSong?.id && currentTime < 0.5) {
        // Right after handoff the outgoing element just became standby; leave
        // its src/load untouched until the incoming track passes 0.5s (any
        // song change clears the guard immediately).
        return;
      }
      deferStandbyAfterHandoffRef.current = null;
    }

    const active = audioRef.current;
    const standby = active === deckBRef.current ? deckARef.current : deckBRef.current;
    if (!standby) return;

    const trackDuration = duration || currentSong?.duration || 0;
    const remaining = trackDuration - currentTime;
    let url: string | null = null;
    let targetId: string | null = null;
    if (currentSong && trackDuration > 0 && remaining <= PRELOAD_REMAINING_SECONDS) {
      const nextSong = getNextSong({ queue, queueIndex, shuffle, repeat, shuffledIndices });
      if (nextSong) {
        targetId = nextSong.id;
        url = streamUrl(nextSong.id, { preload: true });
      }
    }

    const record = getDeckRecord(standby);
    if (!url || !targetId) {
      if (record.preload) clearDeckSource(standby);
      return;
    }
    if (record.songId === targetId && record.url === url) return;
    assignDeckSource(standby, url, targetId, true);
  }, [currentTime, duration, currentSong?.id, queue, queueIndex, shuffle, repeat, shuffledIndices, activeDeck]);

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

  const resumeAudioGraph = (audio?: HTMLAudioElement | null) => {
    const graph = (audio ?? audioRef.current) ? audioGraphs.get((audio ?? audioRef.current)!) : undefined;
    const ctx = graph?.ctx ?? audioContextRef.current;
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  };

  const isActiveDeck = (event: SyntheticEvent<HTMLAudioElement>) => event.currentTarget === audioRef.current;

  const handlePlay = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (!isActiveDeck(event)) return;
    clearStalledTimer();
    consecutivePlayErrorsRef.current = 0;
    resumeAudioGraph(event.currentTarget);
    play();
  };

  const handlePlaying = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (!isActiveDeck(event)) return;
    clearStalledTimer();
    consecutivePlayErrorsRef.current = 0;
    resumeAudioGraph(event.currentTarget);
    play();
  };

  // Element-initiated pauses (OS audio interruptions, some headphone
  // disconnects) never go through the store; sync the store and Media
  // Session back to 'paused' when they happen mid-playback on the active deck.
  const handlePause = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (!isActiveDeck(event)) return;
    clearStalledTimer();
    if (usePlayer.getState().status === 'playing' && event.currentTarget.paused) {
      usePlayer.getState().pause();
    }
  };

  const handleWaiting = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (!isActiveDeck(event)) return;
    const currentStatus = usePlayer.getState().status;
    if (currentStatus === 'playing') {
      setStatus('loading');
      armStalledTimer();
    } else if (currentStatus === 'loading') {
      armStalledTimer();
    }
  };

  const handleLoadedMetadata = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (!isActiveDeck(event)) return;
    const audio = event.currentTarget;
    getDeckRecord(audio).error = false;
    setDuration(audio.duration || 0);
    continuity.onLoadedMetadataRestore();
  };

  const handleTimeUpdate = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (!isActiveDeck(event)) return;
    const audio = event.currentTarget;
    // Progress means playback is healthy; cancel any pending stall error.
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

  const reportGaplessNowPlaying = (songId: string) => {
    if (!userId || getShareToken()) return;
    api(`/me/now-playing?c=${encodeURIComponent(tabClientId())}`, {
      method: 'POST',
      body: JSON.stringify({ songId }),
      keepalive: true,
    }).catch(() => {});
  };

  const handleEnded = (event: SyntheticEvent<HTMLAudioElement>) => {
    const outgoingEl = event.currentTarget;
    if (outgoingEl !== audioRef.current) return;
    clearStalledTimer();
    const state = usePlayer.getState();
    const outgoing = state.currentSong;
    if (outgoing) {
      const trackDuration = outgoingEl.duration || outgoing.duration || 0;
      scrobble(outgoing.id, trackDuration, trackDuration);
    }

    if (state.repeat === 'one') {
      // Repeat-one replays the same element and song id: no src assignment or
      // load(), just rewind and re-arm the scrobble guard.
      lastScrobbledRef.current = null;
      if (outgoingEl.currentTime !== 0) outgoingEl.currentTime = 0;
      state.onEnded();
      outgoingEl.play().catch(handlePlayError);
    } else {
      const nextSong = getNextSong(state);
      const standbyEl = outgoingEl === deckBRef.current ? deckARef.current : deckBRef.current;
      const standbyRecord = standbyEl ? getDeckRecord(standbyEl) : null;
      const expectedPreloadUrl = nextSong ? streamUrl(nextSong.id, { preload: true }) : null;
      const canGaplessHandoff = Boolean(
        nextSong &&
        standbyEl &&
        standbyRecord &&
        standbyRecord.preload &&
        standbyRecord.songId === nextSong.id &&
        standbyRecord.url === expectedPreloadUrl &&
        !standbyRecord.error &&
        standbyEl.getAttribute('src'),
      );

      if (nextSong && standbyEl && standbyRecord && canGaplessHandoff) {
        // Switch the active pointer BEFORE store updates or play() so every
        // synchronous handler and effect operates on the incoming deck.
        audioRef.current = standbyEl;
        lastScrobbledRef.current = null;
        standbyRecord.preload = false;
        standbyRecord.error = false;
        if (standbyEl.currentTime !== 0) standbyEl.currentTime = 0;
        lastHandoffRef.current = { element: standbyEl, songId: nextSong.id };
        deferStandbyAfterHandoffRef.current = nextSong.id;
        resumeAudioGraph(standbyEl);
        // Start playback synchronously inside the ended user-activation chain;
        // the song-change effect sees lastHandoffRef and skips src/load.
        standbyEl.play().catch(handlePlayError);
        state.onEnded();
        if (standbyEl.duration && Number.isFinite(standbyEl.duration)) {
          setDuration(standbyEl.duration);
        }
        consecutivePlayErrorsRef.current = 0;
        setActiveDeck(standbyEl === deckARef.current ? 'a' : 'b');
        // Standby bytes arrived via preload=1 which skipped RecordStream; tell
        // the now-playing tracker which track is audible now (once, no scrobble).
        reportGaplessNowPlaying(nextSong.id);
      } else {
        // End of queue (next() sets idle), stale queue target, or standby load
        // failure: canonical store transition; when a next song exists the
        // song-change effect loads its normal non-preload stream on active deck.
        lastScrobbledRef.current = null;
        state.onEnded();
      }
    }

    // Sleep timer "end of track": the current song has finished and the
    // store has advanced; stop playback here instead of playing on.
    const afterAdvance = usePlayer.getState();
    if (afterAdvance.sleepTimer.mode === 'endOfTrack') {
      if (afterAdvance.status === 'playing') {
        afterAdvance.pause();
      }
      audioRef.current?.pause();
      afterAdvance.clearSleepTimer();
      notify(SLEEP_TIMER_ENDED_MESSAGE, 'info');
    }
  };

  const handleError = (event: SyntheticEvent<HTMLAudioElement>) => {
    const el = event.currentTarget;
    if (el !== audioRef.current) {
      // Standby codec/load failures never interrupt the audible track; the
      // flag forces a normal non-preload stream load at handoff.
      getDeckRecord(el).error = true;
      return;
    }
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
        ref={setDeckARef}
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
      />
      <audio
        ref={setDeckBRef}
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
    </>
  );
}
