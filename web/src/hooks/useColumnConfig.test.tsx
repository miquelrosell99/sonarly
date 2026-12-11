import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useColumnConfig,
  resolveColumns,
  readStoredColumnConfig,
  COLUMN_CONFIG_STORAGE_KEY,
} from './useColumnConfig.js';

const AVAILABLE = [
  { key: 'title', label: 'Title' },
  { key: 'artist', label: 'Artist' },
  { key: 'album', label: 'Album' },
  { key: 'duration', label: 'Duration' },
];

const naturalKeys = AVAILABLE.map((column) => column.key);

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('useColumnConfig', () => {
  it('defaults to the natural order with every column visible', () => {
    const { result } = renderHook(() => useColumnConfig('songs', AVAILABLE));

    expect(result.current.visibleKeys).toEqual(naturalKeys);
    expect(result.current.entries.map((entry) => entry.visible)).toEqual([true, true, true, true]);
    expect(result.current.entries.map((entry) => entry.label)).toEqual(['Title', 'Artist', 'Album', 'Duration']);
  });

  it('keeps opt-in columns hidden by default, including when loading an older saved layout', () => {
    const available = [...AVAILABLE, { key: 'genre', label: 'Genre', defaultVisible: false }];
    window.localStorage.setItem(
      COLUMN_CONFIG_STORAGE_KEY,
      JSON.stringify({ version: 1, views: { songs: { order: naturalKeys, hidden: [] } } }),
    );
    const first = renderHook(() => useColumnConfig('songs', available));

    expect(first.result.current.visibleKeys).toEqual(naturalKeys);
    expect(first.result.current.entries.find((entry) => entry.key === 'genre')?.visible).toBe(false);

    act(() => first.result.current.save(first.result.current.entries.map((entry) => (
      entry.key === 'genre' ? { ...entry, visible: true } : entry
    ))));
    expect(first.result.current.visibleKeys).toEqual([...naturalKeys, 'genre']);
    first.unmount();

    const second = renderHook(() => useColumnConfig('songs', available));
    expect(second.result.current.visibleKeys).toEqual([...naturalKeys, 'genre']);
  });

  it('hides a column and persists the config across hook instances (round-trip)', () => {
    const first = renderHook(() => useColumnConfig('songs', AVAILABLE));
    act(() => first.result.current.save(first.result.current.entries.map((entry) => (
      entry.key === 'duration' ? { ...entry, visible: false } : entry
    ))));
    expect(first.result.current.visibleKeys).toEqual(['title', 'artist', 'album']);
    first.unmount();

    const stored = JSON.parse(window.localStorage.getItem(COLUMN_CONFIG_STORAGE_KEY)!);
    expect(stored.version).toBe(1);
    expect(stored.views.songs).toEqual({ order: naturalKeys, hidden: ['duration'] });

    const second = renderHook(() => useColumnConfig('songs', AVAILABLE));
    expect(second.result.current.visibleKeys).toEqual(['title', 'artist', 'album']);
  });

  it('never hides locked columns, even from hand-edited storage', () => {
    const first = renderHook(() => useColumnConfig('songs', AVAILABLE));
    act(() => first.result.current.save(first.result.current.entries.map((entry) => (
      entry.key === 'title' ? { ...entry, visible: false } : entry
    ))));
    expect(first.result.current.visibleKeys).toEqual(naturalKeys);
    first.unmount();

    // Poisoned storage: title listed as hidden anyway.
    window.localStorage.setItem(
      COLUMN_CONFIG_STORAGE_KEY,
      JSON.stringify({ version: 1, views: { songs: { order: naturalKeys, hidden: ['title', 'duration'] } } }),
    );
    const second = renderHook(() => useColumnConfig('songs', AVAILABLE));
    expect(second.result.current.visibleKeys).toEqual(['title', 'artist', 'album']);
  });

  it('reorders columns, persists the order, and keeps hidden columns hidden', () => {
    const first = renderHook(() => useColumnConfig('songs', AVAILABLE));
    const draft = first.result.current.entries.map((entry) => (
      entry.key === 'album' ? { ...entry, visible: false } : entry
    ));
    act(() => first.result.current.save([draft[0], draft[1], draft[3], draft[2]]));
    expect(first.result.current.visibleKeys).toEqual(['title', 'artist', 'duration']);
    first.unmount();

    const stored = JSON.parse(window.localStorage.getItem(COLUMN_CONFIG_STORAGE_KEY)!);
    expect(stored.views.songs.order).toEqual(['title', 'artist', 'duration', 'album']);
    expect(stored.views.songs.hidden).toEqual(['album']);

    const second = renderHook(() => useColumnConfig('songs', AVAILABLE));
    expect(second.result.current.visibleKeys).toEqual(['title', 'artist', 'duration']);
  });

  it('keeps per-view configs isolated under one storage key', () => {
    const songs = renderHook(() => useColumnConfig('songs', AVAILABLE));
    const artistTracks = renderHook(() =>
      useColumnConfig('artist-tracks', [
        { key: 'title', label: 'Title' },
        { key: 'album', label: 'Album' },
        { key: 'duration', label: 'Duration' },
      ]),
    );

    act(() => songs.result.current.save(songs.result.current.entries.map((entry) => (
      entry.key === 'artist' ? { ...entry, visible: false } : entry
    ))));
    const artistDraft = artistTracks.result.current.entries;
    act(() => artistTracks.result.current.save([artistDraft[0], artistDraft[2], artistDraft[1]]));

    expect(songs.result.current.visibleKeys).toEqual(['title', 'album', 'duration']);
    expect(artistTracks.result.current.visibleKeys).toEqual(['title', 'duration', 'album']);

    const stored = JSON.parse(window.localStorage.getItem(COLUMN_CONFIG_STORAGE_KEY)!);
    expect(Object.keys(stored.views).sort()).toEqual(['artist-tracks', 'songs']);
  });

  it('falls back to defaults on corrupt or version-mismatched storage', () => {
    window.localStorage.setItem(COLUMN_CONFIG_STORAGE_KEY, 'not-json{');
    const corrupt = renderHook(() => useColumnConfig('songs', AVAILABLE));
    expect(corrupt.result.current.visibleKeys).toEqual(naturalKeys);
    corrupt.unmount();

    window.localStorage.setItem(
      COLUMN_CONFIG_STORAGE_KEY,
      JSON.stringify({ version: 99, views: { songs: { order: ['duration'], hidden: ['title'] } } }),
    );
    const future = renderHook(() => useColumnConfig('songs', AVAILABLE));
    expect(future.result.current.visibleKeys).toEqual(naturalKeys);
  });

  it('drops unknown stored keys and appends new columns in their natural position', () => {
    window.localStorage.setItem(
      COLUMN_CONFIG_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        views: { songs: { order: ['duration', 'bogus', 'title'], hidden: ['bogus', 'artist'] } },
      }),
    );
    const { result } = renderHook(() => useColumnConfig('songs', AVAILABLE));

    expect(result.current.visibleKeys).toEqual(['duration', 'title', 'album']);
    expect(result.current.entries.map((entry) => entry.key)).toEqual(['duration', 'title', 'artist', 'album']);
  });

  it('does nothing when no config key is provided', () => {
    const { result } = renderHook(() => useColumnConfig(undefined, AVAILABLE));
    act(() => result.current.save(result.current.entries.map((entry) => (
      entry.key === 'duration' ? { ...entry, visible: false } : entry
    ))));
    expect(result.current.visibleKeys).toEqual(naturalKeys);
    expect(window.localStorage.getItem(COLUMN_CONFIG_STORAGE_KEY)).toBeNull();
  });
});

describe('resolveColumns', () => {
  it('maps visible keys back onto the caller column definitions in order', () => {
    const columns = [
      { key: 'title', render: () => 't' },
      { key: 'artist', render: () => 'a' },
      { key: 'duration', render: () => 'd' },
    ];
    expect(resolveColumns(columns, ['duration', 'title']).map((column) => column.key)).toEqual(['duration', 'title']);
  });
});

describe('readStoredColumnConfig', () => {
  it('returns undefined for missing or malformed views', () => {
    expect(readStoredColumnConfig('songs')).toBeUndefined();
    window.localStorage.setItem(COLUMN_CONFIG_STORAGE_KEY, JSON.stringify({ version: 1, views: { songs: { order: 'nope' } } }));
    expect(readStoredColumnConfig('songs')).toEqual({ order: [], hidden: [] });
    expect(readStoredColumnConfig('other')).toBeUndefined();
  });
});
