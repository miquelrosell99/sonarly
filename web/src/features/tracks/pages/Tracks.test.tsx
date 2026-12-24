import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
import { Router } from 'wouter';
import type { User } from '../../../types';
import { Tracks } from './Tracks.js';
import { renderWithQueryClient } from '../../../lib/testing.js';

const mockApi = vi.hoisted(() => vi.fn());

vi.mock('../../../lib/api.js', () => ({
  api: (...args: unknown[]) => mockApi(...args),
}));

const user = { id: 'user-1', username: 'listener', isAdmin: false } as User;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Tracks', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/songs') {
        return {
          songs: [
            { id: 'song-1', title: 'Track One', artistName: 'Artist A', albumName: 'Album A', duration: 60, genre: 'Jazz', coverArt: 'cover-one', albumCoverArt: 'album-one' },
            { id: 'song-2', title: 'Track Two', artistName: 'Artist B', albumName: 'Album B', duration: 90 },
          ],
        };
      }
      return {};
    });
  });

  it('loads tracks through the songs query family (loading → success)', async () => {
    renderWithQueryClient(
      <Router>
        <Tracks user={user} />
      </Router>,
    );

    await waitFor(() => {
      expect(screen.getByText('Track One')).toBeTruthy();
    });
    expect(screen.getByText('Track Two')).toBeTruthy();
    expect(mockApi).toHaveBeenCalledWith('/songs');
  });

  it('offers every song metadata column as opt-in and renders a field when enabled', async () => {
    const { container } = renderWithQueryClient(
      <Router>
        <Tracks user={user} />
      </Router>,
    );
    await waitFor(() => expect(screen.getByText('Track One')).toBeTruthy());
    const artwork = container.querySelector('img');
    expect(artwork?.getAttribute('src')).toBe('/api/cover-art/album-one');
    expect(artwork?.getAttribute('alt')).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    const dialog = screen.getByRole('dialog', { name: 'Configure columns' });
    const names = within(dialog).getAllByRole('checkbox').map((checkbox) => checkbox.getAttribute('aria-label'));
    expect(names).toEqual([
      'Title column',
      'Artist column',
      'Album column',
      'Duration column',
      'Favorite column',
      'Rating column',
      'Title (combined) column',
      'Title (artist) column',
      'Album Artist column',
      'Genre column',
      'Year column',
      'Original Year column',
      'Original Release Date column',
      'Release Date column',
      'Track Number column',
      'Disc Number column',
      'Total Tracks column',
      'Total Discs column',
      'Bit Depth column',
      'Bit Rate column',
      'Sample Rate column',
      'Channels column',
      'Codec column',
      'Atmos column',
      'BPM column',
      'Replay Gain column',
      'Average Rating column',
      'Display Artist column',
      'Display Album Artist column',
      'Composers column',
      'Producers column',
      'ISRCs column',
      'Comment column',
      'Sort Name column',
      'Mood column',
      'Media Type column',
      'Original Artist column',
      'Remix Of column',
      'Modified column',
      'MusicBrainz ID column',
      'MusicBrainz Track ID column',
      'MusicBrainz Work ID column',
      'MusicBrainz Disc ID column',
    ]);
    const cb1 = screen.getByRole('checkbox', { name: 'Genre column' }) as HTMLInputElement;
    expect(cb1.checked).toBe(false);
    const cb2 = screen.getByRole('checkbox', { name: 'Bit Depth column' }) as HTMLInputElement;
    expect(cb2.checked).toBe(false);
    const cb3 = screen.getByRole('checkbox', { name: 'Favorite column' }) as HTMLInputElement;
    expect(cb3.checked).toBe(true);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Genre column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('columnheader', { name: 'Genre' })).toBeTruthy();
    expect(screen.getByText('Jazz')).toBeTruthy();
  });

  it('opens a song context menu on right click', async () => {
    renderWithQueryClient(
      <Router>
        <Tracks user={user} />
      </Router>,
    );
    await waitFor(() => expect(screen.getByText('Track One')).toBeTruthy());

    const row = screen.getByText('Track One').closest('tr');
    expect(row).not.toBeNull();
    fireEvent.contextMenu(row!);

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Add to playlist' })).toBeTruthy();
  });

  it('drops its cache when the library:changed prefixes are invalidated (SSE contract)', async () => {
    const { queryClient } = renderWithQueryClient(
      <Router>
        <Tracks user={user} />
      </Router>,
    );

    await waitFor(() => {
      expect(screen.getByText('Track One')).toBeTruthy();
    });
    expect(mockApi).toHaveBeenCalledTimes(1);

    await queryClient.invalidateQueries({ queryKey: ['songs'] });

    await waitFor(() => {
      expect(mockApi).toHaveBeenCalledTimes(2);
    });
  });
});

describe('Tracks metadata editing from context menu', () => {
  it('opens the edit dialog when Edit is chosen on a track context menu', async () => {
    window.localStorage.clear();
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/songs') {
        return { songs: [{ id: 'song-1', title: 'Track One', artistName: 'Artist A', albumName: 'Album A', duration: 60 }] };
      }
      if (path === '/suggestions') return { suggestions: [] };
      return {};
    });
    const adminUser = { ...user, isAdmin: true };
    renderWithQueryClient(
      <Router>
        <Tracks user={adminUser} />
      </Router>,
    );
    await screen.findByText('Track One');
    fireEvent.contextMenu(screen.getByText('Track One').closest('tr') as HTMLElement);
    const editItem = await screen.findByRole('menuitem', { name: 'Edit' });
    fireEvent.click(editItem);
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    expect(within(screen.getByRole('dialog')).getByLabelText('Title')).toBeTruthy();
  });
});
