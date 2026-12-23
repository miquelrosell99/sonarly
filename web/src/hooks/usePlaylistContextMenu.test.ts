import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import * as React from 'react';
import type { components } from '../contract/schema.js';
import type { Playlist } from '../types';
import { api } from '../lib/api.js';
import { songFromPlaylistEntry } from '../lib/entityMappers.js';
import { usePlaylistContextMenu } from './usePlaylistContextMenu.js';

const playActions = vi.hoisted(() => ({
  playSong: vi.fn(),
  playSongs: vi.fn(),
  shufflePlay: vi.fn(),
  playNext: vi.fn(),
  addToQueue: vi.fn(),
}));

vi.mock('./usePlayActions.js', () => ({
  usePlayActions: () => playActions,
}));

const mockNotify = vi.hoisted(() => ({ notify: vi.fn() }));

vi.mock('../contexts/NotificationContext.js', () => ({
  useNotification: () => mockNotify,
}));

vi.mock('../lib/api.js', () => ({
  api: vi.fn(),
}));

const mockDownload = vi.hoisted(() => ({
  downloadTrackUrl: vi.fn((id: string) => `/api/stream/${id}?download=1`),
  saveUrl: vi.fn(),
  downloadSongs: vi.fn(),
}));

vi.mock('../lib/download.js', () => mockDownload);

const mockedApi = vi.mocked(api);
const mockedDownloadSongs = vi.mocked(mockDownload.downloadSongs);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.pushState({}, '', '/');
});

type PlaylistEntry = components['schemas']['PlaylistEntry'];

// The hook widens wire entries to Songs through songFromPlaylistEntry; the
// play-action assertions expect that mapped output.
const mappedSongs = (entries: PlaylistEntry[]) => entries.map(songFromPlaylistEntry);

function createHarness(
  playlist: Playlist,
  onEdit: () => void,
  onConvert: () => void,
  options?: { onShare?: () => void; onDelete?: () => void; allowDownload?: boolean },
) {
  return function PlaylistMenuHarness() {
    const sections = usePlaylistContextMenu(playlist, onEdit, onConvert, options);
    return React.createElement(
      'div',
      { 'data-testid': 'menu' },
      sections.flatMap((section, sectionIndex) =>
        section.items.map((item) =>
          React.createElement('button', {
            key: item.id,
            'data-testid': item.id,
            'data-section': String(sectionIndex),
            'data-variant': item.variant,
            disabled: item.isDisabled,
            onClick: item.onAction,
          }, item.label),
        ),
      ),
    );
  };
}

const playlistSongs: PlaylistEntry[] = [
  {
    id: 'song-1',
    title: 'First Track',
    album: 'Test Album',
    albumId: 'album-1',
    artist: 'Test Artist',
    artistId: 'artist-1',
    track: 1,
    discNumber: 1,
    duration: 200,
    explicit: false,
    coverArt: 'cover-1',
    albumCoverArt: 'cover-1',
    type: 'music',
    isDir: false,
    created: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'song-2',
    title: 'Second Track',
    album: 'Test Album',
    albumId: 'album-1',
    artist: 'Test Artist',
    artistId: 'artist-1',
    track: 2,
    discNumber: 1,
    duration: 220,
    explicit: false,
    coverArt: 'cover-1',
    albumCoverArt: 'cover-1',
    type: 'music',
    isDir: false,
    created: '2024-01-01T00:00:00.000Z',
  },
];

const basePlaylist: Playlist = {
  id: 'playlist-1',
  name: 'Test Playlist',
  ownerId: 'user-1',
  visibility: 'private',
  resolveMode: 'tracks',
  songCount: playlistSongs.length,
  starred: false,
  isSmart: false,
  ownerUsername: 'user-1',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

function makeDetail(playlist: Playlist) {
  return {
    playlist: {
      ...playlist,
      songCount: playlistSongs.length,
      entries: playlistSongs,
    },
  };
}

describe('usePlaylistContextMenu', () => {
  it('returns Playback and Edit sections and no Delete action', () => {
    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn());
    render(React.createElement(Harness));

    expect(screen.getByTestId('play')).toBeTruthy();
    expect(screen.getByTestId('play-next')).toBeTruthy();
    expect(screen.getByTestId('add-to-queue')).toBeTruthy();
    expect(screen.getByTestId('edit')).toBeTruthy();
    expect(screen.queryByTestId('delete')).toBeNull();
  });

  it('shows Convert to normal playlist only for smart playlists', () => {
    const normalHarness = createHarness(basePlaylist, vi.fn(), vi.fn());
    const { unmount } = render(React.createElement(normalHarness));
    expect(screen.queryByTestId('convert')).toBeNull();
    unmount();

    const smartPlaylist: Playlist = { ...basePlaylist, isSmart: true };
    const smartHarness = createHarness(smartPlaylist, vi.fn(), vi.fn());
    render(React.createElement(smartHarness));
    expect(screen.getByTestId('convert')).toBeTruthy();
  });

  it('fetches playlist entries and calls playSongs when Play is clicked', async () => {
    mockedApi.mockResolvedValueOnce(makeDetail(basePlaylist));

    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/playlists/playlist-1'));
    expect(playActions.playSongs).toHaveBeenCalledTimes(1);
    expect(playActions.playSongs).toHaveBeenCalledWith(mappedSongs(playlistSongs));
  });

  it('fetches playlist entries and calls playNext with all songs when Play next is clicked', async () => {
    mockedApi.mockResolvedValueOnce(makeDetail(basePlaylist));

    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play-next'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/playlists/playlist-1'));
    expect(playActions.playNext).toHaveBeenCalledTimes(1);
    expect(playActions.playNext).toHaveBeenCalledWith(mappedSongs(playlistSongs));
  });

  it('fetches playlist entries and calls addToQueue with the songs when Add to queue is clicked', async () => {
    mockedApi.mockResolvedValueOnce(makeDetail(basePlaylist));

    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('add-to-queue'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/playlists/playlist-1'));
    expect(playActions.addToQueue).toHaveBeenCalledTimes(1);
    expect(playActions.addToQueue).toHaveBeenCalledWith(mappedSongs(playlistSongs));
  });

  it('fetches playlist entries and calls shufflePlay when Shuffle play is clicked', async () => {
    mockedApi.mockResolvedValueOnce(makeDetail(basePlaylist));

    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('shuffle-play'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/playlists/playlist-1'));
    expect(playActions.shufflePlay).toHaveBeenCalledTimes(1);
    expect(playActions.shufflePlay).toHaveBeenCalledWith(mappedSongs(playlistSongs));
  });

  it('shows Share only when onShare is provided and calls it when clicked', () => {
    const withoutShare = createHarness(basePlaylist, vi.fn(), vi.fn());
    const { unmount } = render(React.createElement(withoutShare));
    expect(screen.queryByTestId('share')).toBeNull();
    unmount();

    const onShare = vi.fn();
    const withShare = createHarness(basePlaylist, vi.fn(), vi.fn(), { onShare });
    render(React.createElement(withShare));

    fireEvent.click(screen.getByTestId('share'));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('shows a danger Delete item only when onDelete is provided and calls it when clicked', () => {
    const onDelete = vi.fn();
    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn(), { onDelete });
    render(React.createElement(Harness));

    const deleteItem = screen.getByTestId('delete');
    expect(deleteItem.getAttribute('data-variant')).toBe('danger');

    fireEvent.click(deleteItem);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('calls onEdit when Edit is clicked', () => {
    const onEdit = vi.fn();
    const Harness = createHarness(basePlaylist, onEdit, vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('edit'));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('calls PUT /api/playlists/:id with isSmart: false and onConvert when Convert is clicked', async () => {
    const smartPlaylist: Playlist = { ...basePlaylist, isSmart: true };
    const updatedPlaylist: Playlist = { ...smartPlaylist, isSmart: false };
    mockedApi.mockResolvedValueOnce({ playlist: updatedPlaylist });

    const onConvert = vi.fn();
    const Harness = createHarness(smartPlaylist, vi.fn(), onConvert);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('convert'));

    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith('/playlists/playlist-1', {
        method: 'PUT',
        body: JSON.stringify({ isSmart: false }),
      }),
    );
    expect(onConvert).toHaveBeenCalledTimes(1);
  });

  it('notifies an error when fetching playlist entries fails', async () => {
    mockedApi.mockRejectedValueOnce(new Error('Network error'));

    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play'));

    await waitFor(() =>
      expect(mockNotify.notify).toHaveBeenCalledWith('Network error', 'error'),
    );
    expect(playActions.playSongs).not.toHaveBeenCalled();
  });

  it('notifies an error when converting a playlist fails', async () => {
    const smartPlaylist: Playlist = { ...basePlaylist, isSmart: true };
    mockedApi.mockRejectedValueOnce(new Error('Save failed'));

    const onConvert = vi.fn();
    const Harness = createHarness(smartPlaylist, vi.fn(), onConvert);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('convert'));

    await waitFor(() =>
      expect(mockNotify.notify).toHaveBeenCalledWith('Save failed', 'error'),
    );
    expect(onConvert).not.toHaveBeenCalled();
  });

  it('fetches playlist entries and packs a ZIP download when Download is clicked', async () => {
    mockedApi.mockResolvedValueOnce(makeDetail(basePlaylist));

    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('download'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/playlists/playlist-1'));
    expect(mockedDownloadSongs).toHaveBeenCalledTimes(1);
    expect(mockedDownloadSongs).toHaveBeenCalledWith(playlistSongs.map((entry) => entry.id));
  });

  it('hides Download when allowDownload is false', () => {
    const Harness = createHarness(basePlaylist, vi.fn(), vi.fn(), { allowDownload: false });
    render(React.createElement(Harness));

    expect(screen.queryByTestId('download')).toBeNull();
  });

  it('hides Download from share-token guests unless the playlist flag is passed', () => {
    window.history.pushState({}, '', '/playlists/playlist-1?shareToken=tok');

    const HarnessNoFlag = createHarness(basePlaylist, vi.fn(), vi.fn());
    const { unmount } = render(React.createElement(HarnessNoFlag));
    expect(screen.queryByTestId('download')).toBeNull();
    unmount();

    const HarnessFlagged = createHarness(basePlaylist, vi.fn(), vi.fn(), { allowDownload: true });
    render(React.createElement(HarnessFlagged));
    expect(screen.getByTestId('download')).toBeTruthy();
  });
});
