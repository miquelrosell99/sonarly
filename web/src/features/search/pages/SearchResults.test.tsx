import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { User } from '../../../types';
import { SearchResults } from './SearchResults.js';
import { NotificationProvider } from '../../../contexts/NotificationContext.js';
import * as apiModule from '../../../lib/api.js';

const mockUser = { id: 'u1', username: 'test', isAdmin: false } as User;

const mockLocation = (search: string) => {
  Object.defineProperty(window, 'location', {
    writable: true,
    value: { pathname: '/search', search, hash: '', href: `http://localhost/search${search}` },
  });
};

function renderWithRouter(search: string, user = mockUser) {
  mockLocation(search);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    queryClient,
    ...render(
      <Router>
        <QueryClientProvider client={queryClient}>
          <NotificationProvider>
            <SearchResults user={user} />
          </NotificationProvider>
        </QueryClientProvider>
      </Router>,
    ),
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SearchResults', () => {
  it('renders a type-to-search prompt when query is empty', () => {
    renderWithRouter('');
    expect(screen.getByText('Type to search')).toBeTruthy();
  });

  it('fetches and renders songs for the selected type', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [
        {
          id: 'song-1',
          title: 'Alpha Song',
          artistName: 'Alpha Artist',
          albumName: 'Alpha Album',
          filePath: '/data/library/song1.mp3',
          mtime: 0,
          checksum: '',
        },
      ],
      albums: [],
      artists: [],
      playlists: [],
    });

    renderWithRouter('?q=alpha&type=songs');

    await waitFor(() => {
      expect(screen.getByText('Songs matching "alpha"')).toBeTruthy();
    });
    expect(screen.getByText('Alpha Song')).toBeTruthy();
    expect(screen.getByText('Alpha Artist')).toBeTruthy();
    expect(screen.getByText('Alpha Album')).toBeTruthy();
  });

  it('renders an explicit badge for explicit songs', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [
        {
          id: 'song-1',
          title: 'Explicit Song',
          artistName: 'Alpha Artist',
          albumName: 'Alpha Album',
          explicit: true,
          filePath: '/data/library/song1.mp3',
          mtime: 0,
          checksum: '',
        },
      ],
      albums: [],
      artists: [],
      playlists: [],
    });

    renderWithRouter('?q=alpha&type=songs');

    await waitFor(() => {
      expect(screen.getByText('Explicit Song')).toBeTruthy();
    });
    expect(screen.getByLabelText('Explicit')).toBeTruthy();
  });

  it('blurs explicit song titles when the user prefers blurred explicit titles', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [
        {
          id: 'song-1',
          title: 'Explicit Song',
          artistName: 'Alpha Artist',
          explicit: true,
          filePath: '/data/library/song1.mp3',
          mtime: 0,
          checksum: '',
        },
      ],
      albums: [],
      artists: [],
      playlists: [],
    });

    renderWithRouter('?q=alpha&type=songs', { ...mockUser, blurExplicitTitles: true });

    await waitFor(() => {
      expect(screen.getByText('Explicit Song')).toBeTruthy();
    });
    expect(screen.getByText('Explicit Song').parentElement?.className.includes('blur-sm')).toBe(true);
  });

  it('fetches and renders albums for the selected type', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [],
      albums: [
        {
          id: 'album-1',
          name: 'Alpha Album',
          artistName: 'Alpha Artist',
          year: 2024,
        },
      ],
      artists: [],
      playlists: [],
    });

    renderWithRouter('?q=alpha&type=albums');

    await waitFor(() => {
      expect(screen.getByText('Albums matching "alpha"')).toBeTruthy();
    });
    expect(screen.getByText('Alpha Album')).toBeTruthy();
    expect(screen.getByText('Alpha Artist • 2024')).toBeTruthy();
  });

  it('fetches and renders artists for the selected type', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [],
      albums: [],
      artists: [{ id: 'artist-1', name: 'Alpha Artist' }],
      playlists: [],
    });

    renderWithRouter('?q=alpha&type=artists');

    await waitFor(() => {
      expect(screen.getByText('Artists matching "alpha"')).toBeTruthy();
    });
    expect(screen.getByText('Alpha Artist')).toBeTruthy();
  });

  it('fetches and renders playlists for the selected type', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [],
      albums: [],
      artists: [],
      playlists: [
        {
          id: 'playlist-1',
          name: 'Alpha Playlist',
          ownerUsername: 'owner',
          visibility: 'public',
          ownerId: 'owner-1',
          songIds: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    renderWithRouter('?q=alpha&type=playlists');

    await waitFor(() => {
      expect(screen.getByText('Playlists matching "alpha"')).toBeTruthy();
    });
    expect(screen.getByText('Alpha Playlist')).toBeTruthy();
    expect(screen.getByText('owner')).toBeTruthy();
  });

  it('defaults to songs when type is invalid', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [{ id: 'song-1', title: 'Alpha Song', filePath: '', mtime: 0, checksum: '' }],
      albums: [],
      artists: [],
      playlists: [],
    });

    renderWithRouter('?q=alpha&type=invalid');

    await waitFor(() => {
      expect(screen.getByText('Songs matching "alpha"')).toBeTruthy();
    });
  });

  it('renders a context menu for song results', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [
        {
          id: 'song-1',
          title: 'Alpha Song',
          artistName: 'Alpha Artist',
          albumName: 'Alpha Album',
          filePath: '/data/library/song1.mp3',
          mtime: 0,
          checksum: '',
        },
      ],
      albums: [],
      artists: [],
      playlists: [],
    });

    renderWithRouter('?q=alpha&type=songs', { ...mockUser, isAdmin: true });

    await waitFor(() => {
      expect(screen.getByText('Alpha Song')).toBeTruthy();
    });
    const row = screen.getByText('Alpha Song').closest('tr');
    expect(row).toBeTruthy();
    fireEvent.contextMenu(row!);
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(screen.getByText('Playback')).toBeTruthy();
    expect(screen.getByText('Edit')).toBeTruthy();
  });

  it('refetches when the query param changes (new query key)', async () => {
    const apiSpy = vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [{ id: 'song-1', title: 'Alpha Song', filePath: '', mtime: 0, checksum: '' }],
      albums: [],
      artists: [],
      playlists: [],
    });

    const loc = memoryLocation({ path: '/search?q=alpha&type=songs&limit=50' });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <Router hook={loc.hook}>
        <QueryClientProvider client={queryClient}>
          <NotificationProvider>
            <SearchResults user={mockUser} />
          </NotificationProvider>
        </QueryClientProvider>
      </Router>,
    );

    await waitFor(() => {
      expect(screen.getByText('Songs matching "alpha"')).toBeTruthy();
    });
    expect(apiSpy).toHaveBeenCalledTimes(1);
    expect(apiSpy).toHaveBeenLastCalledWith('/search?q=alpha&type=songs&limit=50');

    loc.navigate('/search?q=beta&type=songs&limit=50');

    await waitFor(() => {
      expect(screen.getByText('Songs matching "beta"')).toBeTruthy();
    });
    expect(apiSpy).toHaveBeenCalledTimes(2);
    expect(apiSpy).toHaveBeenLastCalledWith('/search?q=beta&type=songs&limit=50');
  });

  it('drops its cache when the library:changed prefixes are invalidated (SSE contract)', async () => {
    const apiSpy = vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [{ id: 'song-1', title: 'Alpha Song', filePath: '', mtime: 0, checksum: '' }],
      albums: [],
      artists: [],
      playlists: [],
    });

    const { queryClient } = renderWithRouter('?q=alpha&type=songs');
    await waitFor(() => {
      expect(screen.getByText('Alpha Song')).toBeTruthy();
    });
    expect(apiSpy).toHaveBeenCalledTimes(1);

    // Same key + fresh 30s staleTime: without invalidation a remount-style
    // refetch would be suppressed. The SSE handler invalidates by prefix.
    await queryClient.invalidateQueries({ queryKey: ['search'] });

    await waitFor(() => {
      expect(apiSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('invalidates the albums and artists caches from a song favorite (P5 map)', async () => {
    vi.spyOn(apiModule, 'api').mockResolvedValue({
      songs: [
        {
          id: 'song-1',
          title: 'Alpha Song',
          artistName: 'Alpha Artist',
          albumName: 'Alpha Album',
          starred: false,
          filePath: '',
          mtime: 0,
          checksum: '',
        },
      ],
      albums: [],
      artists: [],
      playlists: [],
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const albumsKey = ['albums', 'list', { libraryId: null }] as const;
    const artistsKey = ['artists', 'list', { libraryId: null }] as const;
    queryClient.setQueryData(albumsKey, { albums: [] });
    queryClient.setQueryData(artistsKey, { artists: [] });

    mockLocation('?q=alpha&type=songs');
    render(
      <Router>
        <QueryClientProvider client={queryClient}>
          <NotificationProvider>
            <SearchResults user={mockUser} />
          </NotificationProvider>
        </QueryClientProvider>
      </Router>,
    );

    await waitFor(() => {
      expect(screen.getByText('Alpha Song')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add favorite' }));

    await waitFor(() => {
      expect(queryClient.getQueryState(albumsKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(artistsKey)?.isInvalidated).toBe(true);
    });
  });
});
