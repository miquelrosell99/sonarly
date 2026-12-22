import { describe, it, expect } from 'vitest';
import { estimateQuotaSongs, parseStorageQuota } from './userForms.js';

describe('parseStorageQuota', () => {
  it('treats 0 and blank as disabled and rejects negative or non-numeric input', () => {
    expect(parseStorageQuota('0')).toBe(0);
    expect(parseStorageQuota('')).toBe(0);
    expect(parseStorageQuota('   ')).toBe(0);
    expect(parseStorageQuota('12.5')).toBe(12.5);
    expect(parseStorageQuota('-1')).toBeUndefined();
    expect(parseStorageQuota('abc')).toBeUndefined();
  });
});

describe('estimateQuotaSongs', () => {
  it('estimates standard 320 kbps MP3 tracks assuming ~4 min per track (9.6 MB/song)', () => {
    expect(estimateQuotaSongs(0)).toBe(0);
    expect(estimateQuotaSongs(1)).toBe(104); // 1e9 / 9.6e6 = 104.16
    expect(estimateQuotaSongs(10)).toBe(1041);
  });
});
