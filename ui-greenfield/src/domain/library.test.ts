import { afterEach, describe, expect, it } from 'vitest';
import { formatCount, formatDuration, formatDurationLong, formatTrackCount, normalizeSearch } from './library';
import { getInitials } from '@/utils/initials';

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

describe('grapheme-safe initials (worst-case.md)', () => {
  const originalSegmenter = Intl.Segmenter;
  afterEach(() => { (Intl as unknown as Record<string, unknown>).Segmenter = originalSegmenter; });
  it('never slices surrogate pairs or ZWJ sequences mid-cluster (including without Intl.Segmenter)', () => {
    (Intl as unknown as Record<string, unknown>).Segmenter = undefined;
    const result = getInitials('👩🏽‍💻 Priya');
    expect(result).not.toContain('�');
    expect(result.startsWith('👩🏽‍💻')).toBe(true);
    expect(result.endsWith('P')).toBe(true);
  });

  it('skips lowercase particles and handles single-word CJK and spacing', () => {
    expect(getInitials('María José de la Cruz y Fernández')).toBe('MF');
    expect(getInitials('王秀英')).toBe('王');
    expect(getInitials('  Sam   Lee ')).toBe('SL');
    expect(getInitials('   ')).toBe('–');
  });
});
