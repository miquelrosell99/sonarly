import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import * as React from 'react';
import type { Album, Song } from '../types';
import { api } from '../lib/api.js';
import { useAlbumContextMenu } from './useAlbumContextMenu.js';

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

interface AlbumDetail {
  album: Album;
  songs: Song[];
}

function createHarness(album: Album, options?: { onDelete?: () => void; isAdmin?: boolean; allowDownload?: boolean }) {
  return function AlbumMenuHarness() {
    const sections = useAlbumContextMenu(album, options);
    return React.createElement(
      'div',
      { 'data-testid': 'menu' },
      sections.flatMap((section, sectionIndex) =>
        section.items.map((item) =>
          React.createElement('button', {
            key: item.id,
            'data-testid': item.id,
            'data-section': String(sectionIndex),
            disabled: item.isDisabled,
            onClick: item.onAction,
          }, item.label),
        ),
      ),
    );
  };
}

const albumSongs: Song[] = [
  {
    id: 'song-1',
    title: 'First Track',
    duration: 200,
    mtime: 1,
    explicit: false,
    active: true,
    starred: false,
    coverArtMissing: false,
    gapless: false,
  },
  {
    id: 'song-2',
    title: 'Second Track',
    duration: 220,
    mtime: 2,
    explicit: false,
    active: true,
    starred: false,
    coverArtMissing: false,
    gapless: false,
  },
  {
    id: 'song-3',
    title: 'Third Track',
    duration: 240,
    mtime: 3,
    explicit: false,
    active: true,
    starred: false,
    coverArtMissing: false,
    gapless: false,
  },
];

const album: Album = {
  id: 'album-1',
  name: 'Test Album',
  shownSongCount: 3,
  active: true,
  totalSongCount: 3,
  explicit: false,
  starred: false,
};

describe('useAlbumContextMenu', () => {
  it('fetches album details and calls playSongs when Play is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ album, songs: albumSongs } as AlbumDetail);

    const Harness = createHarness(album);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/albums/album-1'));
    expect(playActions.playSongs).toHaveBeenCalledTimes(1);
    expect(playActions.playSongs).toHaveBeenCalledWith(albumSongs);
  });

  it('fetches album details and calls shufflePlay when Shuffle play is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ album, songs: albumSongs } as AlbumDetail);

    const Harness = createHarness(album);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('shuffle-play'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/albums/album-1'));
    expect(playActions.shufflePlay).toHaveBeenCalledTimes(1);
    expect(playActions.shufflePlay).toHaveBeenCalledWith(albumSongs);
  });

  it('shows Go to artist only when the album has an artistId and navigates when clicked', () => {
    const withoutArtist = createHarness(album);
    const { unmount } = render(React.createElement(withoutArtist));
    expect(screen.queryByTestId('go-to-artist')).toBeNull();
    unmount();

    const withArtist = createHarness({ ...album, artistId: 'artist-9' });
    render(React.createElement(withArtist));

    fireEvent.click(screen.getByTestId('go-to-artist'));
    expect(window.location.pathname).toBe('/artists/artist-9');
    window.history.pushState({}, '', '/');
  });

  it('fetches album details and calls playNext with all songs when Play next is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ album, songs: albumSongs } as AlbumDetail);

    const Harness = createHarness(album);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play-next'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/albums/album-1'));
    expect(playActions.playNext).toHaveBeenCalledTimes(1);
    expect(playActions.playNext).toHaveBeenCalledWith(albumSongs);
  });

  it('fetches album details and calls addToQueue with the songs when Add to queue is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ album, songs: albumSongs } as AlbumDetail);

    const Harness = createHarness(album);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('add-to-queue'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/albums/album-1'));
    expect(playActions.addToQueue).toHaveBeenCalledTimes(1);
    expect(playActions.addToQueue).toHaveBeenCalledWith(albumSongs);
  });

  it('disables playback items when shownSongCount is 0', () => {
    const emptyAlbum: Album = {
      id: 'album-2',
      name: 'Empty Album',
      shownSongCount: 0,
      active: true,
      totalSongCount: 0,
      explicit: false,
      starred: false,
    };
    const Harness = createHarness(emptyAlbum);
    render(React.createElement(Harness));

    expect((screen.getByTestId('play') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('play-next') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('add-to-queue') as HTMLButtonElement).disabled).toBe(true);
  });

  it('notifies an error when fetching album details fails', async () => {
    mockedApi.mockRejectedValueOnce(new Error('Network error'));

    const Harness = createHarness(album);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play'));

    await waitFor(() =>
      expect(mockNotify.notify).toHaveBeenCalledWith('Network error', 'error'),
    );
    expect(playActions.playSongs).not.toHaveBeenCalled();
  });

  it('shows a danger Delete item when onDelete is provided for an admin', () => {
    const onDelete = vi.fn();
    const Harness = createHarness(album, { onDelete, isAdmin: true });
    render(React.createElement(Harness));

    const deleteButton = screen.getByTestId('delete');
    expect(deleteButton.textContent).toBe('Delete');
    fireEvent.click(deleteButton);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('hides the Delete item when no onDelete is provided', () => {
    const Harness = createHarness(album);
    render(React.createElement(Harness));

    expect(screen.queryByTestId('delete')).toBeNull();
  });

  it('hides the Delete item from non-admins even when onDelete is provided', () => {
    const Harness = createHarness(album, { onDelete: vi.fn(), isAdmin: false });
    render(React.createElement(Harness));

    expect(screen.queryByTestId('delete')).toBeNull();
  });

  it('fetches album details and packs a ZIP download when Download is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ album, songs: albumSongs } as AlbumDetail);

    const Harness = createHarness(album);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('download'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/albums/album-1'));
    expect(mockedDownloadSongs).toHaveBeenCalledTimes(1);
    expect(mockedDownloadSongs).toHaveBeenCalledWith(['song-1', 'song-2', 'song-3']);
  });

  it('hides Download when allowDownload is false', () => {
    const Harness = createHarness(album, { allowDownload: false });
    render(React.createElement(Harness));

    expect(screen.queryByTestId('download')).toBeNull();
  });

  it('hides Download from share-token guests by default', () => {
    window.history.pushState({}, '', '/playlists/pl-1?shareToken=tok');
    const Harness = createHarness(album);
    render(React.createElement(Harness));

    expect(screen.queryByTestId('download')).toBeNull();
  });
});
