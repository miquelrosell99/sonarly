import { describe, expect, it, afterEach } from 'vitest';
import { getInitials } from './initials';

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
