import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { NowPlaying } from './NowPlaying.js';
import { useNowPlaying, resetNowPlaying } from '../stores/nowPlayingStore.js';
import { usePlayer, resetPlayer } from '../../../stores/playerStore.js';
import { NotificationProvider } from '../../../contexts/NotificationContext.js';
import { useSongInteraction } from '../../../hooks/useSongInteraction.js';
import { usePreferences, useUpdatePreferences } from '../../../hooks/usePreferences.js';
import type { User } from '../../../types';

const mockUser = { id: 'u1', username: 'test', isAdmin: false } as User;

vi.mock('wouter', () => ({
  useLocation: () => [{}, vi.fn()],
  Link: ({
    children,
    href,
    onClick,
  }: {
    children: React.ReactNode;
    href: string;
    onClick?: () => void;
  }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
    >
      {children}
    </a>
  ),
}));

vi.mock('../../../hooks/useSongInteraction.js', () => ({
  useSongInteraction: vi.fn(() => ({
    starred: false,
    rating: 0,
    setFavorite: vi.fn(),
    setRating: vi.fn(),
  })),
}));

vi.mock('../../../hooks/usePreferences.js', () => ({
  usePreferences: vi.fn(() => ({
    data: { autoDjEnabled: false, autoDjMode: 'smart' },
  })),
  useUpdatePreferences: vi.fn(() => ({ mutate: vi.fn() })),
}));

function Wrapper({ children }: { children: React.ReactNode }) {
  return <NotificationProvider>{children}</NotificationProvider>;
}

beforeEach(() => {
  resetNowPlaying();
  resetPlayer();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('NowPlaying', () => {
  it('does not render when closed', () => {
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders when open', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue([{ id: 's1', title: 'Song', artistName: 'Artist', albumName: 'Album' } as any], 0);
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Song' })).toBeTruthy();
    expect(screen.getAllByText('Artist').length).toBeGreaterThan(0);
  });

  it('closes when the chevron button is clicked', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue([{ id: 's1', title: 'Song', artistName: 'Artist' } as any], 0);
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    fireEvent.click(screen.getByRole('button', { name: /close now playing/i }));
    expect(useNowPlaying.getState().isOpen).toBe(false);
  });

  it('closes on escape', async () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue([{ id: 's1', title: 'Song', artistName: 'Artist' } as any], 0);
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', bubbles: true });
    await waitFor(() => expect(useNowPlaying.getState().isOpen).toBe(false));
  });

  it('keeps Tab focus cycling inside the overlay (audit F27c)', async () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Song', artistId: 'a1', artistName: 'Artist', albumId: 'alb1', albumName: 'Album' } as any],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    const dialog = screen.getByRole('dialog');

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    expect(focusable.length).toBeGreaterThan(1);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    // Shift+Tab from the first control wraps to the last instead of falling
    // through to the PlayerBar/Sidebar underneath the aria-modal overlay.
    first.focus();
    fireEvent.keyDown(document.activeElement ?? first, { key: 'Tab', shiftKey: true, bubbles: true });
    await waitFor(() => expect(document.activeElement).toBe(last));
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tab from the last control wraps back to the first.
    fireEvent.keyDown(document.activeElement ?? last, { key: 'Tab', bubbles: true });
    await waitFor(() => expect(document.activeElement).toBe(first));
  });

  it('does not close when a queue context menu is open and Escape is pressed', async () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [
        { id: 's1', title: 'Current', artistName: 'Artist' } as any,
        { id: 's2', title: 'Next', artistName: 'Artist' } as any,
      ],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    // QueuePanel is lazy (audit F19): the queue tab chunk resolves after open.
    fireEvent.contextMenu(await screen.findByText('Next'));
    expect(screen.queryByRole('menu')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape', bubbles: true });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeFalsy());
    expect(useNowPlaying.getState().isOpen).toBe(true);
  });

  it('renders clickable metadata links with correct hrefs', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [
        {
          id: 's1',
          title: 'Song',
          artistId: 'a1',
          artistName: 'Artist',
          albumId: 'alb1',
          albumName: 'Album',
          year: 2020,
        } as any,
      ],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    const titleLink = screen.getByRole('link', { name: 'Song' });
    const artistLink = screen.getByRole('link', { name: 'Artist' });
    const albumLink = screen.getByRole('link', { name: 'Album' });
    const yearLink = screen.getByRole('link', { name: '2020' });

    expect(titleLink.getAttribute('href')).toBe('/tracks/s1');
    expect(artistLink.getAttribute('href')).toBe('/artists/a1');
    expect(albumLink.getAttribute('href')).toBe('/albums/alb1');
    expect(yearLink.getAttribute('href')).toBe('/years/2020');
    expect(albumLink.parentElement?.textContent).toContain('·');
  });

  it('closes the dialog when a metadata link is clicked', async () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [
        {
          id: 's1',
          title: 'Song',
          artistId: 'a1',
          artistName: 'Artist',
          albumId: 'alb1',
          albumName: 'Album',
          year: 2020,
        } as any,
      ],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    fireEvent.click(await screen.findByRole('link', { name: 'Song' }));
    expect(useNowPlaying.getState().isOpen).toBe(false);

    useNowPlaying.getState().open();
    fireEvent.click(await screen.findByRole('link', { name: 'Artist' }));
    expect(useNowPlaying.getState().isOpen).toBe(false);

    useNowPlaying.getState().open();
    fireEvent.click(await screen.findByRole('link', { name: 'Album' }));
    expect(useNowPlaying.getState().isOpen).toBe(false);

    useNowPlaying.getState().open();
    fireEvent.click(await screen.findByRole('link', { name: '2020' }));
    expect(useNowPlaying.getState().isOpen).toBe(false);
  });

  it('does not render links when metadata ids are missing', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [
        {
          id: 's1',
          title: 'Song',
          artistName: 'Artist',
          albumName: 'Album',
          year: 2020,
        } as any,
      ],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    expect(screen.getByRole('link', { name: 'Song' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Artist' })).toBeFalsy();
    expect(screen.queryByRole('link', { name: 'Album' })).toBeFalsy();
    expect(screen.getByRole('link', { name: '2020' })).toBeTruthy();
  });

  it('renders an explicit badge for explicit tracks', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Explicit Song', artistName: 'Artist', explicit: true } as any],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    expect(screen.getByRole('link', { name: 'Explicit Song' })).toBeTruthy();
    expect(screen.getByLabelText('Explicit')).toBeTruthy();
  });

  it('does not render an explicit badge for clean tracks', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Clean Song', artistName: 'Artist', explicit: false } as any],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    expect(screen.getByRole('link', { name: 'Clean Song' })).toBeTruthy();
    expect(screen.queryByLabelText('Explicit')).toBeNull();
  });

  it('blurs the title when the user prefers blurred explicit titles', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Explicit Song', artistName: 'Artist', explicit: true } as any],
      0,
    );
    render(<NowPlaying user={{ ...mockUser, blurExplicitTitles: true }} />, { wrapper: Wrapper });

    const title = screen.getByRole('link', { name: 'Explicit Song' });
    expect(title.parentElement?.className.includes('blur-sm')).toBe(true);
  });

  it('renders the album cover art when available', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Song', artistName: 'Artist', coverArt: 'song-cover', albumCoverArt: 'album-cover' } as any],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    expect(screen.getByAltText('Cover art for Song').getAttribute('src')).toBe('/api/cover-art/album-cover');
  });

  it('falls back to the song cover art when no album cover art exists', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Song', artistName: 'Artist', coverArt: 'song-cover' } as any],
      0,
    );
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    expect(screen.getByAltText('Cover art for Song').getAttribute('src')).toBe('/api/cover-art/song-cover');
  });

  it('renders favorite and rating controls', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Song', artistName: 'Artist' } as any],
      0,
    );
    vi.mocked(useSongInteraction).mockReturnValue({
      starred: true,
      rating: 3,
      setFavorite: vi.fn(),
      setRating: vi.fn(),
    });
    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });

    expect(screen.getByRole('button', { name: 'Remove favorite' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Rating' })).toBeTruthy();
  });

  it('toggles favorite and updates the current song', async () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Song', artistName: 'Artist', starred: false } as any],
      0,
    );
    const setFavorite = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useSongInteraction).mockReturnValue({
      starred: false,
      rating: 0,
      setFavorite,
      setRating: vi.fn(),
    });

    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Add favorite' }));

    await waitFor(() => expect(setFavorite).toHaveBeenCalledWith(true));
    expect(usePlayer.getState().currentSong?.starred).toBe(true);
  });

  it('updates rating and the current song', async () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Song', artistName: 'Artist' } as any],
      0,
    );
    const setRating = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useSongInteraction).mockReturnValue({
      starred: false,
      rating: 0,
      setFavorite: vi.fn(),
      setRating,
    });

    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Rate 4 stars' }));

    await waitFor(() => expect(setRating).toHaveBeenCalledWith(4));
    expect(usePlayer.getState().currentSong?.rating).toBe(4);
  });

  it('toggles Auto DJ from the header', () => {
    useNowPlaying.getState().open();
    usePlayer.getState().playQueue(
      [{ id: 's1', title: 'Song', artistName: 'Artist' } as any],
      0,
    );
    const mutate = vi.fn();
    vi.mocked(usePreferences).mockReturnValue({
      data: { autoDjEnabled: false, autoDjMode: 'smart' },
    } as any);
    vi.mocked(useUpdatePreferences).mockReturnValue({ mutate } as any);

    render(<NowPlaying user={mockUser} />, { wrapper: Wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Auto DJ: off' }));

    expect(mutate).toHaveBeenCalledWith({ autoDjEnabled: true });
  });
});
