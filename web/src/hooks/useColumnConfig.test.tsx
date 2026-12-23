import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useColumnConfig,
  resolveColumns,
  readStoredColumnConfig,
  upgradeColumnStorage,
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
    expect(stored.views.songs).toEqual({ order: naturalKeys, hidden: ['duration'], widths: {} });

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
      { id: 'title', render: () => 't' },
      { id: 'artist', render: () => 'a' },
      { id: 'duration', render: () => 'd' },
    ];
    expect(resolveColumns(columns, ['duration', 'title']).map((column) => column.id)).toEqual(['duration', 'title']);
  });
});

describe('table layout storage upgrade and widths', () => {
  it('migrates legacy sonarly-columns once, removes the legacy key, and preserves order/hidden', () => {
    window.localStorage.setItem('sonarly-columns', JSON.stringify({
      version: 1,
      views: { songs: { order: ['artist', 'title', 'duration', 'album'], hidden: ['album'] } },
    }));
    const { result } = renderHook(() => useColumnConfig('songs', AVAILABLE));

    expect(window.localStorage.getItem('sonarly-columns')).toBeNull();
    expect(result.current.visibleKeys).toEqual(['artist', 'title', 'duration']);
    expect(result.current.entries.map((entry) => entry.key)).toEqual(['artist', 'title', 'duration', 'album']);

    const nextStore = JSON.parse(window.localStorage.getItem(COLUMN_CONFIG_STORAGE_KEY)!);
    expect(nextStore.version).toBe(1);
    expect(nextStore.views.songs.widths).toEqual({});
  });

  it('merges legacy views without overwriting already saved new-layout views and drops corrupt legacy data', () => {
    window.localStorage.setItem(COLUMN_CONFIG_STORAGE_KEY, JSON.stringify({
      version: 1,
      views: { songs: { order: ['title', 'duration', 'artist', 'album'], hidden: [], widths: { title: 240 } } },
    }));
    window.localStorage.setItem('sonarly-columns', JSON.stringify({
      version: 1,
      views: {
        songs: { order: ['album', 'title', 'artist', 'duration'], hidden: ['album'] },
        legacyOnly: { order: ['title', 'album'], hidden: ['album'] },
      },
    }));
    upgradeColumnStorage(window.localStorage);
    expect(window.localStorage.getItem('sonarly-columns')).toBeNull();
    const stored = JSON.parse(window.localStorage.getItem(COLUMN_CONFIG_STORAGE_KEY)!);
    expect(stored.views.songs.order).toEqual(['title', 'duration', 'artist', 'album']);
    expect(stored.views.songs.widths).toEqual({ title: 240 });
    expect(stored.views.legacyOnly.order).toEqual(['title', 'album']);

    window.localStorage.setItem('sonarly-columns', '{bad json');
    expect(upgradeColumnStorage(window.localStorage)).toBe(true);
    expect(window.localStorage.getItem('sonarly-columns')).toBeNull();
  });

  it('persists column widths via saveWidths and filters widths to available columns', () => {
    const first = renderHook(() => useColumnConfig('songs', AVAILABLE));
    act(() => first.result.current.saveWidths({ title: 280, artist: 160, unknown: 100, bad: -5 }));
    first.unmount();

    const second = renderHook(() => useColumnConfig('songs', AVAILABLE));
    expect(second.result.current.widths).toEqual({ title: 280, artist: 160 });
  });
});

describe('readStoredColumnConfig', () => {
  it('returns undefined for missing or malformed views', () => {
    expect(readStoredColumnConfig('songs')).toBeUndefined();
    window.localStorage.setItem(COLUMN_CONFIG_STORAGE_KEY, JSON.stringify({ version: 1, views: { songs: { order: 'nope' } } }));
    expect(readStoredColumnConfig('songs')).toEqual({ order: [], hidden: [], widths: {} });
    expect(readStoredColumnConfig('other')).toBeUndefined();
  });
});
