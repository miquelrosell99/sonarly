import { streamUrl } from '../../lib/streamUrl.js';

export interface AudioBufferLike {
  readonly length: number;
  readonly duration: number;
  readonly numberOfChannels: number;
}

export interface GainNodeLike {
  gain: { value: number };
  connect(destination: unknown): unknown;
  disconnect(): void;
}

export interface BufferSourceLike {
  buffer: AudioBufferLike | null;
  onended: (() => void) | null;
  connect(destination: unknown): unknown;
  disconnect(): void;
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly sampleRate: number;
  readonly destination: unknown;
  createGain(): GainNodeLike;
  createBufferSource(): BufferSourceLike;
  createMediaElementSource?(element: HTMLMediaElement): { connect(destination: unknown): unknown };
  decodeAudioData?(data: ArrayBuffer): Promise<AudioBufferLike>;
  resume(): Promise<void>;
  close?(): Promise<void>;
}

export interface NextTrackTarget {
  songId: string | null;
  repeatOne?: boolean;
}

export interface BoundaryHandoffInfo {
  outgoingSongId: string;
  outgoingDurationSeconds: number;
  nextSongId: string;
  nextDurationSeconds: number;
  positionSeconds: number;
  isRepeatOne: boolean;
}

export interface WebAudioEngineCallbacks {
  onAudibleTrackStart?: (songId: string) => void;
  onPosition?: (songId: string, positionSeconds: number) => void;
  onBufferReady?: (songId: string, durationSeconds: number) => void;
  onBoundaryHandoff?: (info: BoundaryHandoffInfo) => void;
  onQueueEnd?: (info: { songId: string; durationSeconds: number }) => void;
  onCurrentTrackUnavailable?: (songId: string) => void;
  onNextTrackUnavailable?: (info: {
    outgoingSongId: string;
    nextSongId: string;
    outgoingDurationSeconds: number;
  }) => void;
}

export interface WebAudioEngineOptions {
  context?: AudioContextLike;
  contextFactory?: () => AudioContextLike;
  fetchBytes?: (url: string, signal: AbortSignal) => Promise<ArrayBuffer>;
  decodeAudio?: (data: ArrayBuffer) => Promise<AudioBufferLike>;
  buildStreamUrl?: (songId: string, options?: { preload?: boolean }) => string;
  getNextTarget?: () => NextTrackTarget;
  callbacks?: WebAudioEngineCallbacks;
  maxCacheBytes?: number;
  minScheduleLeadSeconds?: number;
  boundaryTimerSlackMs?: number;
  positionTickMs?: number;
  initialVolume?: number;
}

interface Voice {
  id: number;
  songId: string;
  source: BufferSourceLike;
  buffer: AudioBufferLike;
  startCtxTime: number;
  offsetSeconds: number;
  stoppedManually: boolean;
}

interface ScheduledNext {
  voice: Voice;
  songId: string;
  repeatOne: boolean;
  endCtxTime: number;
}

export const DEFAULT_MAX_CACHE_BYTES = 256 * 1024 * 1024;
const DEFAULT_MIN_SCHEDULE_LEAD = 0.15;
const DEFAULT_BOUNDARY_SLACK_MS = 8;
const DEFAULT_POSITION_TICK_MS = 200;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function audioBufferByteSize(buffer: AudioBufferLike): number {
  return buffer.length * buffer.numberOfChannels * 4;
}

export class AudioBufferLruCache {
  private readonly map = new Map<string, AudioBufferLike>();
  private totalBytes = 0;

  constructor(private readonly maxBytes: number) {}

  get size(): number {
    return this.map.size;
  }

  get bytes(): number {
    return this.totalBytes;
  }

  peek(key: string): AudioBufferLike | undefined {
    return this.map.get(key);
  }

  touch(key: string): void {
    const value = this.map.get(key);
    if (!value) return;
    this.map.delete(key);
    this.map.set(key, value);
  }

  put(key: string, buffer: AudioBufferLike, pinnedKeys: ReadonlySet<string> = new Set()): void {
    const existing = this.map.get(key);
    if (existing) this.totalBytes -= audioBufferByteSize(existing);
    this.map.delete(key);
    this.map.set(key, buffer);
    this.totalBytes += audioBufferByteSize(buffer);
    this.evict(pinnedKeys);
  }

  evict(pinnedKeys: ReadonlySet<string>): void {
    for (const [key, value] of this.map) {
      if (this.totalBytes <= this.maxBytes) break;
      if (pinnedKeys.has(key)) continue;
      this.map.delete(key);
      this.totalBytes -= audioBufferByteSize(value);
    }
  }
}

async function defaultFetchBytes(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal, credentials: 'same-origin' });
  if (!res.ok) throw new Error(`Stream request failed (${res.status})`);
  return res.arrayBuffer();
}

function browserAudioContext(): AudioContextLike {
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) throw new Error('Web Audio API unavailable');
  return new Ctor() as unknown as AudioContextLike;
}

export class WebAudioEngine {
  private readonly ctx: AudioContextLike;
  private readonly closeOnDispose: boolean;
  private readonly replayGainNode: GainNodeLike;
  private readonly userVolumeNode: GainNodeLike;
  private readonly fetchBytes: (url: string, signal: AbortSignal) => Promise<ArrayBuffer>;
  private readonly decodeAudio: (data: ArrayBuffer) => Promise<AudioBufferLike>;
  private readonly buildUrl: (songId: string, options?: { preload?: boolean }) => string;
  private readonly getNextTargetOption?: () => NextTrackTarget;
  private readonly callbacks: WebAudioEngineCallbacks;
  private readonly cache: AudioBufferLruCache;
  private readonly minLead: number;
  private readonly timerSlackMs: number;
  private readonly tickMs: number;

  private activeSongId: string | null = null;
  private currentBuffer: AudioBufferLike | null = null;
  private currentVoice: Voice | null = null;
  private scheduledNext: ScheduledNext | null = null;
  private offsetSeconds = 0;
  private playing = false;
  private disposed = false;
  private audibleStartReported = false;
  private inInitialBufferReady = false;
  private inBoundaryCheck = false;

  private voiceSeq = 0;
  private loadGeneration = 0;
  private boundaryGeneration = 0;
  private nextPrefetchToken = 0;
  private lastBoundaryHandledVoiceId = 0;

  private internalNextSongId: string | null = null;
  private internalRepeatOne = false;
  private prefetchFailedSongId: string | null = null;
  private nextFetchSongId: string | null = null;
  private nextFetchController: AbortController | null = null;
  private loadAbortController: AbortController | null = null;
  private currentLoadSongId: string | null = null;

  private boundaryTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: WebAudioEngineOptions = {}) {
    this.closeOnDispose = !options.context;
    this.ctx = options.context ?? options.contextFactory?.() ?? browserAudioContext();
    this.replayGainNode = this.ctx.createGain();
    this.userVolumeNode = this.ctx.createGain();
    this.replayGainNode.gain.value = 1;
    this.userVolumeNode.gain.value = clamp(options.initialVolume ?? 1, 0, 1);
    this.replayGainNode.connect(this.userVolumeNode);
    this.userVolumeNode.connect(this.ctx.destination);

    this.fetchBytes = options.fetchBytes ?? defaultFetchBytes;
    this.decodeAudio = options.decodeAudio ?? (async (data) => {
      if (!this.ctx.decodeAudioData) throw new Error('decodeAudioData unavailable');
      return this.ctx.decodeAudioData(data);
    });
    this.buildUrl = options.buildStreamUrl ?? ((songId, opts) => streamUrl(songId, opts));
    this.getNextTargetOption = options.getNextTarget;
    this.callbacks = options.callbacks ?? {};
    this.cache = new AudioBufferLruCache(options.maxCacheBytes ?? DEFAULT_MAX_CACHE_BYTES);
    this.minLead = options.minScheduleLeadSeconds ?? DEFAULT_MIN_SCHEDULE_LEAD;
    this.timerSlackMs = options.boundaryTimerSlackMs ?? DEFAULT_BOUNDARY_SLACK_MS;
    this.tickMs = options.positionTickMs ?? DEFAULT_POSITION_TICK_MS;
  }

  getAudioContext(): AudioContextLike {
    return this.ctx;
  }

  getUserVolumeGain(): GainNodeLike {
    return this.userVolumeNode;
  }

  getReplayGainGain(): GainNodeLike {
    return this.replayGainNode;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  hasCachedBuffer(songId: string): boolean {
    return this.cache.peek(songId) !== undefined;
  }

  getCacheStats(): { entries: number; bytes: number; pinnedSongIds: string[] } {
    return {
      entries: this.cache.size,
      bytes: this.cache.bytes,
      pinnedSongIds: Array.from(this.pinnedKeys()),
    };
  }

  getFailedPrefetchSongId(): string | null {
    return this.prefetchFailedSongId;
  }

  getScheduledNextInfo(): { songId: string; startCtxTime: number; endCtxTime: number } | null {
    if (!this.scheduledNext) return null;
    return {
      songId: this.scheduledNext.songId,
      startCtxTime: this.scheduledNext.voice.startCtxTime,
      endCtxTime: this.scheduledNext.endCtxTime,
    };
  }

  getActiveSongId(): string | null {
    if (this.playing && this.scheduledNext && this.ctx.currentTime >= this.scheduledNext.voice.startCtxTime) {
      return this.scheduledNext.songId;
    }
    return this.activeSongId;
  }

  getDuration(): number {
    return this.currentBuffer?.duration ?? 0;
  }

  getCurrentEndCtxTime(): number | null {
    if (!this.currentVoice || !this.currentBuffer) return null;
    return this.endCtxTimeOf(this.currentVoice);
  }

  getPosition(): number {
    if (!this.playing) return this.offsetSeconds;
    const voice = this.selectClockAudibleVoice();
    if (!voice) return this.offsetSeconds;
    if (this.ctx.currentTime <= voice.startCtxTime) {
      return clamp(voice.offsetSeconds, 0, voice.buffer.duration);
    }
    return clamp(voice.offsetSeconds + (this.ctx.currentTime - voice.startCtxTime), 0, voice.buffer.duration);
  }

  setVolume(volume: number): void {
    this.userVolumeNode.gain.value = clamp(volume, 0, 1);
  }

  setReplayGain(factor: number): void {
    this.replayGainNode.gain.value = Number.isFinite(factor) && factor > 0 ? factor : 1;
  }

  resumeContext(): void {
    if (this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume().catch(() => {});
      } catch {
        // Ignore context resume failures.
      }
    }
  }

  async loadAndPlay(
    songId: string,
    options: { offsetSeconds?: number; autoplay?: boolean } = {},
  ): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.loadGeneration;
    this.loadAbortController?.abort();
    this.loadAbortController = null;

    this.abortNextFetch();
    this.clearBoundaryTimer();
    this.boundaryGeneration += 1;
    this.cancelScheduledNext();
    this.stopVoice(this.currentVoice);
    this.currentVoice = null;

    this.prefetchFailedSongId = null;
    this.activeSongId = songId;
    this.currentLoadSongId = songId;
    this.currentBuffer = null;
    this.offsetSeconds = Math.max(0, options.offsetSeconds ?? 0);
    this.playing = options.autoplay ?? true;
    this.audibleStartReported = false;

    if (this.playing) {
      this.resumeContext();
      this.startTickTimer();
    }

    const cached = this.cache.peek(songId);
    if (cached) {
      this.cache.touch(songId);
      this.applyCurrentBuffer(songId, cached);
      return;
    }

    const controller = new AbortController();
    this.loadAbortController = controller;
    try {
      const bytes = await this.fetchBytes(this.buildUrl(songId, { preload: true }), controller.signal);
      if (generation !== this.loadGeneration || this.disposed) return;
      const buffer = await this.decodeAudio(bytes);
      if (!(buffer.duration > 0)) throw new Error('Decoded empty audio buffer');
      this.cache.put(songId, buffer, new Set([...this.pinnedKeys(), songId]));
      this.evictCache();
      if (generation !== this.loadGeneration || this.disposed) return;
      this.applyCurrentBuffer(songId, buffer);
    } catch (err) {
      if (generation !== this.loadGeneration || this.disposed) return;
      if ((err as { name?: string } | null)?.name === 'AbortError') return;
      this.currentLoadSongId = null;
      this.playing = false;
      this.stopTickTimer();
      this.callbacks.onCurrentTrackUnavailable?.(songId);
    }
  }

  setNextTarget(nextSongId: string | null, repeatOne = false): void {
    if (nextSongId !== this.internalNextSongId || repeatOne !== this.internalRepeatOne) {
      this.prefetchFailedSongId = null;
    }
    this.internalNextSongId = nextSongId;
    this.internalRepeatOne = repeatOne;

    const targetSongId = this.effectiveNextSongId();
    if (this.nextFetchSongId && this.nextFetchSongId !== targetSongId) {
      this.abortNextFetch();
    }
    if (this.scheduledNext && this.scheduledNext.songId !== targetSongId) {
      this.cancelScheduledNext();
      this.clearBoundaryTimer();
      this.boundaryGeneration += 1;
    }

    this.prefetchNextIfNeeded();
    this.maybeScheduleNext();
    if (this.playing && !this.scheduledNext) this.armBoundaryTimer();
    this.evictCache();
  }

  play(): void {
    if (this.disposed) return;
    this.resumeContext();
    if (this.playing) return;
    if (!this.currentBuffer || !this.activeSongId) {
      if (this.activeSongId) {
        this.playing = true;
        this.startTickTimer();
      }
      return;
    }
    this.playing = true;
    if (this.offsetSeconds >= this.currentBuffer.duration) this.offsetSeconds = 0;
    this.startCurrentVoiceAt(this.offsetSeconds);
    this.startTickTimer();
    this.prefetchNextIfNeeded();
    this.maybeScheduleNext();
    this.armBoundaryTimer();
    if (!this.audibleStartReported) {
      this.audibleStartReported = true;
      this.callbacks.onAudibleTrackStart?.(this.activeSongId);
    }
    this.emitPosition();
  }

  pause(): void {
    if (this.disposed || !this.playing) return;
    const pos = this.getPosition();
    this.stopTransportVoicesAndTimers();
    this.playing = false;
    this.offsetSeconds = this.currentBuffer
      ? clamp(pos, 0, this.currentBuffer.duration)
      : pos;
    this.emitPosition();
  }

  stop(): void {
    this.loadGeneration += 1;
    this.boundaryGeneration += 1;
    this.abortNextFetch();
    this.loadAbortController?.abort();
    this.loadAbortController = null;
    this.stopTransportVoicesAndTimers();
    this.playing = false;
    this.activeSongId = null;
    this.currentLoadSongId = null;
    this.currentBuffer = null;
    this.offsetSeconds = 0;
  }

  seek(seconds: number): void {
    if (this.disposed) return;
    const maxDur = this.currentBuffer ? this.currentBuffer.duration : Number.POSITIVE_INFINITY;
    const target = Math.max(0, Math.min(seconds, maxDur));
    this.offsetSeconds = target;

    this.cancelScheduledNext();
    this.clearBoundaryTimer();
    this.boundaryGeneration += 1;
    this.stopVoice(this.currentVoice);
    this.currentVoice = null;

    if (this.currentBuffer && this.playing && !this.inInitialBufferReady) {
      this.startCurrentVoiceAt(target);
    }
    this.emitPosition();
    this.prefetchNextIfNeeded();
    this.maybeScheduleNext();
    if (this.playing && this.currentBuffer) this.armBoundaryTimer();
    this.evictCache();
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    try { this.replayGainNode.disconnect(); } catch { /* ignore */ }
    try { this.userVolumeNode.disconnect(); } catch { /* ignore */ }
    if (this.closeOnDispose && this.ctx.close) {
      try { void this.ctx.close().catch(() => {}); } catch { /* ignore */ }
    }
  }

  private applyCurrentBuffer(songId: string, buffer: AudioBufferLike): void {
    this.currentLoadSongId = null;
    this.currentBuffer = buffer;
    this.offsetSeconds = this.offsetSeconds >= buffer.duration ? 0 : Math.max(0, this.offsetSeconds);
    this.evictCache();

    this.inInitialBufferReady = true;
    try {
      this.callbacks.onBufferReady?.(songId, buffer.duration);
    } finally {
      this.inInitialBufferReady = false;
    }

    if (this.disposed || this.activeSongId !== songId) return;
    this.offsetSeconds = this.offsetSeconds >= buffer.duration ? 0 : clamp(this.offsetSeconds, 0, buffer.duration);
    if (this.playing) {
      this.startCurrentVoiceAt(this.offsetSeconds);
      this.startTickTimer();
      if (!this.audibleStartReported) {
        this.audibleStartReported = true;
        this.callbacks.onAudibleTrackStart?.(songId);
      }
    }
    this.prefetchNextIfNeeded();
    this.maybeScheduleNext();
    if (this.playing) this.armBoundaryTimer();
    this.emitPosition();
  }

  private startCurrentVoiceAt(offsetSeconds: number): void {
    if (!this.currentBuffer || !this.activeSongId) return;
    const voice = this.createVoice(this.activeSongId, this.currentBuffer);
    voice.offsetSeconds = offsetSeconds;
    voice.startCtxTime = this.ctx.currentTime;
    voice.source.start(0, offsetSeconds);
    this.currentVoice = voice;
  }

  private createVoice(songId: string, buffer: AudioBufferLike): Voice {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.replayGainNode);
    const voice: Voice = {
      id: ++this.voiceSeq,
      songId,
      source,
      buffer,
      startCtxTime: this.ctx.currentTime,
      offsetSeconds: 0,
      stoppedManually: false,
    };
    source.onended = () => {
      if (voice.stoppedManually || this.disposed) return;
      this.checkBoundary(false);
    };
    return voice;
  }

  private endCtxTimeOf(voice: Voice): number {
    return voice.startCtxTime + (voice.buffer.duration - voice.offsetSeconds);
  }

  private selectClockAudibleVoice(): Voice | null {
    const candidates = [this.currentVoice, this.scheduledNext?.voice ?? null].filter(
      (v): v is Voice => Boolean(v && !v.stoppedManually),
    );
    if (candidates.length === 0) return null;
    let best: Voice | null = null;
    for (const candidate of candidates) {
      if (candidate.startCtxTime <= this.ctx.currentTime) {
        if (!best || candidate.startCtxTime > best.startCtxTime) best = candidate;
      }
    }
    if (best) return best;
    return this.currentVoice ?? candidates[0];
  }

  private resolveNextTarget(): NextTrackTarget {
    if (this.getNextTargetOption) return this.getNextTargetOption();
    return { songId: this.internalNextSongId, repeatOne: this.internalRepeatOne };
  }

  private effectiveNextSongId(): string | null {
    const target = this.resolveNextTarget();
    if (target.repeatOne) return target.songId ?? this.currentVoice?.songId ?? this.activeSongId;
    return target.songId;
  }

  private pinnedKeys(): ReadonlySet<string> {
    const pinned = new Set<string>();
    if (this.currentVoice && this.currentBuffer && this.playing) pinned.add(this.currentVoice.songId);
    else if (this.currentBuffer && this.activeSongId) pinned.add(this.activeSongId);
    if (this.scheduledNext) pinned.add(this.scheduledNext.songId);
    const nextTargetId = this.effectiveNextSongId();
    if (nextTargetId && this.cache.peek(nextTargetId)) pinned.add(nextTargetId);
    return pinned;
  }

  private evictCache(): void {
    this.cache.evict(this.pinnedKeys());
  }

  private prefetchNextIfNeeded(): void {
    const target = this.resolveNextTarget();
    const targetSongId = target.repeatOne
      ? (target.songId ?? this.currentVoice?.songId ?? this.activeSongId)
      : target.songId;
    if (!targetSongId) return;
    if (this.cache.peek(targetSongId)) {
      this.maybeScheduleNext();
      return;
    }
    if (this.currentLoadSongId === targetSongId) return;
    if (this.prefetchFailedSongId === targetSongId) return;
    if (this.nextFetchSongId === targetSongId) return;

    if (this.nextFetchController) this.abortNextFetch();
    const controller = new AbortController();
    const token = ++this.nextPrefetchToken;
    this.nextFetchController = controller;
    this.nextFetchSongId = targetSongId;
    const url = this.buildUrl(targetSongId, { preload: true });

    void (async () => {
      try {
        const bytes = await this.fetchBytes(url, controller.signal);
        const buffer = await this.decodeAudio(bytes);
        if (!(buffer.duration > 0)) throw new Error('Decoded empty audio buffer');
        if (this.disposed) return;
        this.cache.put(targetSongId, buffer, new Set([...this.pinnedKeys(), targetSongId]));
        if (token !== this.nextPrefetchToken || this.effectiveNextSongId() !== targetSongId) {
          this.evictCache();
          return;
        }
        if (this.nextFetchSongId === targetSongId) {
          this.nextFetchSongId = null;
          this.nextFetchController = null;
        }
        this.prefetchFailedSongId = null;
        this.evictCache();
        if (this.playing) {
          this.maybeScheduleNext();
          this.checkBoundary(false);
        }
      } catch (err) {
        if (this.disposed || token !== this.nextPrefetchToken) return;
        if ((err as { name?: string } | null)?.name === 'AbortError') return;
        if (this.effectiveNextSongId() !== targetSongId) return;
        if (this.nextFetchSongId === targetSongId) {
          this.nextFetchSongId = null;
          this.nextFetchController = null;
        }
        this.prefetchFailedSongId = targetSongId;
        this.checkBoundary(false);
      }
    })();
  }

  private maybeScheduleNext(): void {
    if (this.disposed || !this.playing || !this.currentBuffer || !this.currentVoice || this.currentVoice.stoppedManually) {
      return;
    }
    const currentVoice = this.currentVoice;
    const endCtxTime = this.endCtxTimeOf(currentVoice);
    const target = this.resolveNextTarget();
    const targetSongId = target.repeatOne
      ? currentVoice.songId
      : target.songId;
    const targetBuffer = targetSongId
      ? (target.repeatOne ? currentVoice.buffer : this.cache.peek(targetSongId))
      : undefined;

    if (this.scheduledNext) {
      const matches =
        Boolean(targetSongId) &&
        this.scheduledNext.songId === targetSongId &&
        Math.abs(this.scheduledNext.voice.startCtxTime - endCtxTime) < 1e-9;
      if (matches) {
        if (!this.boundaryTimer) this.armBoundaryTimer();
        return;
      }
      this.cancelScheduledNext();
      this.clearBoundaryTimer();
      this.boundaryGeneration += 1;
    }

    if (!targetSongId || !targetBuffer) {
      if (this.playing) this.armBoundaryTimer();
      return;
    }

    const lead = endCtxTime - this.ctx.currentTime;
    if (lead <= 0) {
      this.checkBoundary(false);
      return;
    }
    if (lead < this.minLead) {
      this.armBoundaryTimer();
      return;
    }

    const nextVoice = this.createVoice(targetSongId, targetBuffer);
    nextVoice.offsetSeconds = 0;
    nextVoice.startCtxTime = endCtxTime;
    nextVoice.source.start(endCtxTime, 0);
    this.scheduledNext = { voice: nextVoice, songId: targetSongId, repeatOne: Boolean(target.repeatOne), endCtxTime };
    this.cache.touch(targetSongId);
    this.evictCache();
    this.armBoundaryTimer();
  }

  private armBoundaryTimer(): void {
    this.clearBoundaryTimer();
    if (!this.playing || !this.currentVoice || !this.currentBuffer) return;
    const endCtxTime = this.endCtxTimeOf(this.currentVoice);
    const delayMs = Math.max(0, (endCtxTime - this.ctx.currentTime) * 1000 + this.timerSlackMs);
    const generation = this.boundaryGeneration;
    this.boundaryTimer = setTimeout(() => {
      this.boundaryTimer = null;
      if (generation !== this.boundaryGeneration || this.disposed) return;
      this.checkBoundary(true);
    }, delayMs);
  }

  private checkBoundary(fromTimer: boolean): void {
    if (this.inBoundaryCheck || this.disposed || !this.playing || !this.currentVoice || !this.currentBuffer) return;
    const voice = this.currentVoice;
    const endCtxTime = this.endCtxTimeOf(voice);
    if (this.ctx.currentTime < endCtxTime) {
      if (fromTimer) this.armBoundaryTimer();
      return;
    }
    if (this.lastBoundaryHandledVoiceId === voice.id) return;

    this.inBoundaryCheck = true;
    try {
      const target = this.resolveNextTarget();
      const targetSongId = target.repeatOne ? voice.songId : target.songId;

      if (targetSongId) {
        const targetBuffer = target.repeatOne ? this.currentBuffer : this.cache.peek(targetSongId);
        if (this.scheduledNext && this.scheduledNext.songId === targetSongId) {
          const nextVoice = this.scheduledNext.voice;
          this.lastBoundaryHandledVoiceId = voice.id;
          voice.stoppedManually = true;
          voice.source.onended = null;
          try { voice.source.disconnect(); } catch { /* ignore */ }
          const positionInNext = clamp(this.ctx.currentTime - nextVoice.startCtxTime, 0, nextVoice.buffer.duration);
          this.scheduledNext = null;
          this.commitHandoff(
            nextVoice,
            voice,
            targetSongId,
            target.repeatOne === true,
            positionInNext,
          );
          return;
        }

        if (targetBuffer) {
          this.lastBoundaryHandledVoiceId = voice.id;
          this.stopVoice(voice);
          this.currentVoice = null;
          if (this.scheduledNext) {
            this.stopVoice(this.scheduledNext.voice);
            this.scheduledNext = null;
          }
          const nextVoice = this.createVoice(targetSongId, targetBuffer);
          nextVoice.offsetSeconds = 0;
          nextVoice.startCtxTime = this.ctx.currentTime;
          nextVoice.source.start(0, 0);
          this.commitHandoff(nextVoice, voice, targetSongId, target.repeatOne === true, 0);
          return;
        }

        if (this.prefetchFailedSongId === targetSongId) {
          this.lastBoundaryHandledVoiceId = voice.id;
          this.stopVoice(voice);
          this.currentVoice = null;
          this.playing = false;
          this.offsetSeconds = voice.buffer.duration;
          this.clearBoundaryTimer();
          this.stopTickTimer();
          this.emitPosition();
          this.callbacks.onNextTrackUnavailable?.({
            outgoingSongId: voice.songId,
            nextSongId: targetSongId,
            outgoingDurationSeconds: voice.buffer.duration,
          });
          return;
        }

        // Next track bytes still fetching/decoding (slow network). The current
        // source has ended on the render thread; the fetch resolution handler
        // and position tick start the next voice immediately on arrival.
        this.armBoundaryTimer();
        return;
      }

      // Queue end (repeat off): no next track.
      this.lastBoundaryHandledVoiceId = voice.id;
      this.stopVoice(voice);
      this.currentVoice = null;
      this.playing = false;
      this.offsetSeconds = voice.buffer.duration;
      this.clearBoundaryTimer();
      this.stopTickTimer();
      this.emitPosition();
      this.callbacks.onQueueEnd?.({
        songId: voice.songId,
        durationSeconds: voice.buffer.duration,
      });
    } finally {
      this.inBoundaryCheck = false;
    }
  }

  private commitHandoff(
    nextVoice: Voice,
    outgoingVoice: Voice,
    nextSongId: string,
    isRepeatOne: boolean,
    positionSeconds: number,
  ): void {
    this.scheduledNext = null;
    this.currentVoice = nextVoice;
    this.currentBuffer = nextVoice.buffer;
    this.activeSongId = nextSongId;
    this.offsetSeconds = positionSeconds;
    this.cache.touch(nextSongId);
    this.evictCache();

    this.callbacks.onBoundaryHandoff?.({
      outgoingSongId: outgoingVoice.songId,
      outgoingDurationSeconds: outgoingVoice.buffer.duration,
      nextSongId,
      nextDurationSeconds: nextVoice.buffer.duration,
      positionSeconds,
      isRepeatOne,
    });
    this.audibleStartReported = true;
    this.callbacks.onAudibleTrackStart?.(nextSongId);
    this.emitPosition();
    this.prefetchNextIfNeeded();
    this.maybeScheduleNext();
    if (!this.boundaryTimer) this.armBoundaryTimer();
  }

  private emitPosition(): void {
    if (!this.activeSongId) return;
    this.callbacks.onPosition?.(this.activeSongId, this.getPosition());
  }

  private startTickTimer(): void {
    if (this.tickTimer !== null) return;
    this.tickTimer = setInterval(() => {
      if (!this.playing || this.disposed) return;
      this.emitPosition();
      this.checkBoundary(false);
      if (this.playing && this.currentVoice) this.maybeScheduleNext();
    }, this.tickMs);
  }

  private stopTickTimer(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private stopTransportVoicesAndTimers(): void {
    this.clearBoundaryTimer();
    this.boundaryGeneration += 1;
    this.stopTickTimer();
    this.cancelScheduledNext();
    this.stopVoice(this.currentVoice);
    this.currentVoice = null;
  }

  private cancelScheduledNext(): void {
    if (!this.scheduledNext) return;
    this.stopVoice(this.scheduledNext.voice);
    this.scheduledNext = null;
  }

  private stopVoice(voice: Voice | null): void {
    if (!voice) return;
    voice.stoppedManually = true;
    voice.source.onended = null;
    try { voice.source.stop(); } catch { /* already stopped or never started */ }
    try { voice.source.disconnect(); } catch { /* ignore */ }
  }

  private clearBoundaryTimer(): void {
    if (this.boundaryTimer !== null) {
      clearTimeout(this.boundaryTimer);
      this.boundaryTimer = null;
    }
  }

  private abortNextFetch(): void {
    this.nextPrefetchToken += 1;
    if (this.nextFetchController) {
      try { this.nextFetchController.abort(); } catch { /* ignore */ }
    }
    this.nextFetchController = null;
    this.nextFetchSongId = null;
  }
}
