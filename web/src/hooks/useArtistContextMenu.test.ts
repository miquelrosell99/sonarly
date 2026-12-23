import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import * as React from 'react';
import type { Artist, Song } from '../types';
import { api } from '../lib/api.js';
import { useArtistContextMenu } from './useArtistContextMenu.js';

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

function createHarness(artist: Artist, onEdit: () => void) {
  return function ArtistMenuHarness() {
    const sections = useArtistContextMenu(artist, onEdit);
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

const artistSongs: Song[] = [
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
];

const artist: Artist = {
  id: 'artist-1',
  name: 'Test Artist',
  active: true,
  starred: false,
};

describe('useArtistContextMenu', () => {
  it('returns Playback and Edit sections and no Delete action', () => {
    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    expect(screen.getByTestId('play')).toBeTruthy();
    expect(screen.getByTestId('play-next')).toBeTruthy();
    expect(screen.getByTestId('add-to-queue')).toBeTruthy();
    expect(screen.getByTestId('edit')).toBeTruthy();
    expect(screen.queryByTestId('delete')).toBeNull();
  });

  it('fetches artist songs and calls playSongs when Play is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ songs: artistSongs });

    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/artists/artist-1/songs'));
    expect(playActions.playSongs).toHaveBeenCalledTimes(1);
    expect(playActions.playSongs).toHaveBeenCalledWith(artistSongs);
  });

  it('fetches artist songs and calls shufflePlay when Shuffle play is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ songs: artistSongs });

    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('shuffle-play'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/artists/artist-1/songs'));
    expect(playActions.shufflePlay).toHaveBeenCalledTimes(1);
    expect(playActions.shufflePlay).toHaveBeenCalledWith(artistSongs);
  });

  it('fetches artist songs and calls playNext with all songs when Play next is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ songs: artistSongs });

    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play-next'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/artists/artist-1/songs'));
    expect(playActions.playNext).toHaveBeenCalledTimes(1);
    expect(playActions.playNext).toHaveBeenCalledWith(artistSongs);
  });

  it('fetches artist songs and calls addToQueue with the songs when Add to queue is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ songs: artistSongs });

    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('add-to-queue'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/artists/artist-1/songs'));
    expect(playActions.addToQueue).toHaveBeenCalledTimes(1);
    expect(playActions.addToQueue).toHaveBeenCalledWith(artistSongs);
  });

  it('calls onEdit when Edit is clicked', () => {
    const onEdit = vi.fn();
    const Harness = createHarness(artist, onEdit);
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('edit'));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('notifies an error when fetching artist songs fails', async () => {
    mockedApi.mockRejectedValueOnce(new Error('Network error'));

    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('play'));

    await waitFor(() =>
      expect(mockNotify.notify).toHaveBeenCalledWith('Network error', 'error'),
    );
    expect(playActions.playSongs).not.toHaveBeenCalled();
  });

  it('fetches artist songs and packs a ZIP download when Download is clicked', async () => {
    mockedApi.mockResolvedValueOnce({ songs: artistSongs });

    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    fireEvent.click(screen.getByTestId('download'));

    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith('/artists/artist-1/songs'));
    expect(mockedDownloadSongs).toHaveBeenCalledWith(['song-1', 'song-2']);
  });

  it('hides Download from share-token guests by default', () => {
    window.history.pushState({}, '', '/playlists/pl-1?shareToken=tok');
    const Harness = createHarness(artist, vi.fn());
    render(React.createElement(Harness));

    expect(screen.queryByTestId('download')).toBeNull();
  });
});
