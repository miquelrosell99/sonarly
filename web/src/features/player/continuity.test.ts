import { describe, it, expect } from 'vitest';
import {
  alignQueueSongs,
  positionToMs,
  resumeSecondsFromMs,
  shouldAdoptServerQueue,
  shouldWriteBookmarkThrottled,
} from './continuity.js';
import type { Song } from '../../types';

describe('playback continuity pure rules (ms wire units)', () => {
  it('converts seconds to integer ms and clamps negatives', () => {
    expect(positionToMs(12.3456)).toBe(12346);
    expect(positionToMs(0)).toBe(0);
    expect(positionToMs(-5)).toBe(0);
    expect(positionToMs(NaN)).toBe(0);
  });

  it('resume position converts ms to seconds and rejects near-end/zero positions', () => {
    expect(resumeSecondsFromMs(45000, 200)).toBe(45);
    // duration 200s -> margin 3s: 197s is too close to the end (would loop last seconds)
    expect(resumeSecondsFromMs(197000, 200)).toBeNull();
    expect(resumeSecondsFromMs(196999, 200)).toBe(196.999);
    expect(resumeSecondsFromMs(0, 200)).toBeNull();
    expect(resumeSecondsFromMs(null, 200)).toBeNull();
    // Unknown duration: still allows a positive position.
    expect(resumeSecondsFromMs(5000, 0)).toBe(5);
  });

  it('throttles bookmark writes to ~12s AND >=5s movement while playing', () => {
    expect(shouldWriteBookmarkThrottled(2000, null, 1000, null)).toBe(true);
    expect(shouldWriteBookmarkThrottled(500, null, 1000, null)).toBe(false);
    // 12s elapsed but only 3s moved -> no write.
    expect(shouldWriteBookmarkThrottled(5000, 2000, 13_000, 1000)).toBe(false);
    // 5s moved but only 8s elapsed -> no write.
    expect(shouldWriteBookmarkThrottled(7000, 2000, 9_000, 1000)).toBe(false);
    // Both satisfied -> write.
    expect(shouldWriteBookmarkThrottled(8000, 2000, 13_000, 1000)).toBe(true);
  });

  it('adopt policy: adopts when server non-empty and local empty or server newer than last sync', () => {
    expect(shouldAdoptServerQueue(['a'], '2026-01-01T00:00:00.000Z', 0, null)).toBe(true);
    expect(shouldAdoptServerQueue(['a'], '2026-01-02T00:00:00.000Z', 3, '2026-01-01T00:00:00.000Z')).toBe(true);
    expect(shouldAdoptServerQueue(['a'], '2026-01-01T00:00:00.000Z', 3, '2026-01-02T00:00:00.000Z')).toBe(false);
    expect(shouldAdoptServerQueue([], '2026-01-03T00:00:00.000Z', 0, null)).toBe(false);
  });

  it('alignQueueSongs repeats duplicate ids and preserves requested order', () => {
    const songs = [{ id: 'b', title: 'B' }, { id: 'a', title: 'A' }] as unknown as Song[];
    const aligned = alignQueueSongs(['a', 'b', 'a'], songs);
    expect(aligned.map((s) => s.id)).toEqual(['a', 'b', 'a']);
    expect(aligned[0]).toBe(aligned[2]);
  });
});
