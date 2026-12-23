import type { Song } from '../../types';
import type { PlayerSong } from '../../stores/player/types.js';

// All position values crossing the wire are milliseconds:
//   - native bookmark PUT { position } and bookmark.position are MILLISECONDS
//     (same unit and rows as Subsonic createBookmark/getBookmarks).
//   - native play-queue positionMs and Subsonic position are MILLISECONDS.
// Player store / <audio>.currentTime are SECONDS; convert explicitly at the edge.

export const BOOKMARK_INTERVAL_MS = 12_000;
export const BOOKMARK_MIN_DELTA_MS = 5_000;
export const QUEUE_PUSH_DEBOUNCE_MS = 2_000;
export const QUEUE_CHECKPOINT_INTERVAL_MS = 20_000;
export const QUEUE_CHECKPOINT_TICK_MS = 5_000;
export const TRACK_END_MARGIN_SECONDS = 3;

export interface BookmarkRow {
  songId: string;
  position: number;
}

export interface WirePlayQueue {
  songIds: string[];
  currentSongId: string | null;
  positionMs: number;
  updatedAt: string | null;
}

export interface WirePlayQueueState {
  queue: WirePlayQueue;
  songs: Song[];
}

export interface PendingSeek {
  songId: string;
  positionMs: number;
  queueIndex: number;
  playSession: number;
}

export function positionToMs(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * 1000);
}

/** Returns resume position in seconds when valid, else null.
 * Rule: must be > 0, finite, and at least 3s before track end when duration
 * is known (near-end positions advance/let track end instead of looping). */
export function resumeSecondsFromMs(positionMs: number | null | undefined, durationSec: number): number | null {
  if (positionMs === null || positionMs === undefined || !Number.isFinite(positionMs) || positionMs <= 0) {
    return null;
  }
  const seconds = positionMs / 1000;
  if (Number.isFinite(durationSec) && durationSec > 0 && seconds >= durationSec - TRACK_END_MARGIN_SECONDS) {
    return null;
  }
  return seconds;
}

/** Throttled bookmark write while playing: first write at >=1s; afterwards
 * at most every ~12s AND only when position moved by >=5s since last write. */
export function shouldWriteBookmarkThrottled(
  positionMs: number,
  lastWrittenMs: number | null,
  nowMs: number,
  lastWriteAtMs: number | null,
): boolean {
  if (positionMs <= 0) return false;
  if (lastWrittenMs === null || lastWriteAtMs === null) return positionMs >= 1000;
  return nowMs - lastWriteAtMs >= BOOKMARK_INTERVAL_MS && Math.abs(positionMs - lastWrittenMs) >= BOOKMARK_MIN_DELTA_MS;
}

/** One coherent restore source-of-truth decision: adopt server queue (and its
 * positionMs) when server non-empty and (local empty OR server updatedAt newer
 * than this device's last-synced marker for this user). */
export function shouldAdoptServerQueue(
  serverSongIds: string[],
  serverUpdatedAt: string | null,
  localQueueLength: number,
  lastSyncedUpdatedAt: string | null,
): boolean {
  if (serverSongIds.length === 0) return false;
  if (localQueueLength === 0) return true;
  if (serverUpdatedAt === null) return false;
  if (lastSyncedUpdatedAt === null) return true;
  return serverUpdatedAt > lastSyncedUpdatedAt;
}

/** Aligns full Song objects 1:1 with ordered songIds (preserves duplicates). */
export function alignQueueSongs(songIds: string[], songs: Song[]): PlayerSong[] {
  const byId = new Map<string, PlayerSong>();
  for (const song of songs) {
    if (!byId.has(song.id)) byId.set(song.id, song as PlayerSong);
  }
  const out: PlayerSong[] = [];
  for (const id of songIds) {
    const song = byId.get(id);
    if (song) out.push(song);
  }
  return out;
}

export function queueSyncKey(songIds: string[], currentIndex: number): string {
  return JSON.stringify([songIds, currentIndex]);
}

export function playerQueueSyncKey(state: { queue: PlayerSong[]; queueIndex: number }): string {
  return queueSyncKey(state.queue.map((s) => s.id), state.queueIndex);
}

export function lastSyncedStorageKey(userId: string): string {
  return `sonarly-playqueue-sync:${userId}`;
}

export function readLastSyncedUpdatedAt(userId: string): string | null {
  try {
    const raw = window.localStorage.getItem(lastSyncedStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt?: unknown };
    return typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
  } catch {
    return null;
  }
}

export function writeLastSyncedUpdatedAt(userId: string, updatedAt: string | null): void {
  try {
    window.localStorage.setItem(lastSyncedStorageKey(userId), JSON.stringify({ updatedAt }));
  } catch {
    // Storage full/unavailable: session still works, conflict check guards writes.
  }
}

export function findBookmarkPositionMs(bookmarks: BookmarkRow[], songId: string): number | null {
  const found = bookmarks.find((b) => b.songId === songId);
  return found && Number.isFinite(found.position) ? found.position : null;
}
