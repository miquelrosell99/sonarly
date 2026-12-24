import { describe, expect, it } from 'vitest';
import { formatCount, formatDuration, formatDurationLong, formatTrackCount, normalizeSearch } from '@/features/library/domain/format';

describe('library domain formatting & search boundaries', () => {
  it('matches diacritic and special-character names without accent bias', () => {
    expect(normalizeSearch('Seán O\'Brien')).toContain('sean');
    expect(normalizeSearch('Håkon Berg')).toBe('hakon berg');
    expect(normalizeSearch('Đặng Thị Ngọc Hân')).toContain('dang');
    expect(normalizeSearch('Sølva')).toBe('solva');
  });

  it('formats track durations and album totals without NaN or negative output', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(600)).toBe('10:00');
    expect(formatDuration(-3)).toBe('0:00');
    expect(formatDurationLong(3600)).toBe('1 hr');
    expect(formatDurationLong(3900)).toBe('1 hr 5 min');
  });

  it('formats pluralized counts and grouped numbers', () => {
    expect(formatTrackCount(0)).toBe('0 tracks');
    expect(formatTrackCount(1)).toBe('1 track');
    expect(formatTrackCount(6)).toBe('6 tracks');
    expect(formatCount(1284)).toBe('1,284');
  });
});
