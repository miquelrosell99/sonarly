import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { User } from '../../types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PlayerBar } from './PlayerBar.js';
import { usePlayer, resetPlayer } from '../../stores/playerStore.js';
import { resetNowPlaying } from '../../features/now-playing/index.js';
import { NotificationProvider } from '../../contexts/NotificationContext.js';

const mockSetFavorite = vi.hoisted(() => vi.fn());
const mockSetRating = vi.hoisted(() => vi.fn());

const mockUpdateCurrentSong = vi.hoisted(() => vi.fn());

const mockUpdatePreferencesMutate = vi.hoisted(() => vi.fn());

const mockPreferences = vi.hoisted(() => ({
  autoDjEnabled: false,
  autoDjMode: 'smart' as const,
  autoDjTopUpThreshold: 5,
  autoDjBatchSize: 10,
}));

const mockUser = { id: 'u1', username: 'test', isAdmin: false } as User;

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderPlayerBar(props?: { user?: User }) {
  return render(
    <QueryClientProvider client={queryClient}>
      <NotificationProvider>
        <PlayerBar {...props} />
      </NotificationProvider>
    </QueryClientProvider>,
  );
}

vi.mock('../../hooks/useSongInteraction.js', () => ({
  useSongInteraction: (_songId: string | undefined, fallback: { starred?: boolean; rating?: number }) => ({
    starred: fallback?.starred ?? false,
    rating: fallback?.rating ?? 0,
    setFavorite: mockSetFavorite,
    setRating: mockSetRating,
  }),
}));

vi.mock('../../hooks/usePreferences.js', () => ({
  usePreferences: () => ({ data: mockPreferences }),
  useUpdatePreferences: () => ({ mutate: mockUpdatePreferencesMutate }),
}));

beforeEach(() => {
  resetPlayer();
  resetNowPlaying();
  usePlayer.setState({ updateCurrentSong: mockUpdateCurrentSong } as any);
  mockPreferences.autoDjEnabled = false;
  mockPreferences.autoDjMode = 'smart';
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PlayerBar', () => {
  it('disables favorite and rating when no track is playing', () => {
    renderPlayerBar();
    expect((screen.getByRole('button', { name: /add favorite/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /rate 3 stars/i }));
    expect(mockSetRating).not.toHaveBeenCalled();
  });

  it('renders favorite and rating for the current song', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist', starred: true, rating: 4 } as any,
    ], 0);

    renderPlayerBar();
    expect(screen.getByText('Now Playing')).toBeTruthy();
    expect((screen.getByRole('button', { name: /remove favorite/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('calls setFavorite when the favorite button is clicked', async () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist', starred: false, rating: 0 } as any,
    ], 0);

    renderPlayerBar();
    fireEvent.click(screen.getByRole('button', { name: /add favorite/i }));
    expect(mockSetFavorite).toHaveBeenCalledWith(true);
    await waitFor(() => expect(mockUpdateCurrentSong).toHaveBeenCalledWith({ starred: true }));
  });

  it('calls setRating when a star is clicked', async () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist', starred: false, rating: 0 } as any,
    ], 0);

    renderPlayerBar();
    fireEvent.click(screen.getByRole('button', { name: /rate 3 stars/i }));
    expect(mockSetRating).toHaveBeenCalledWith(3);
    await waitFor(() => expect(mockUpdateCurrentSong).toHaveBeenCalledWith({ rating: 3 }));
  });

  it('renders separate clickable links for each artist', () => {
    usePlayer.getState().playQueue([
      {
        id: 's1',
        title: 'Now Playing',
        artistEntries: [
          { id: 'a1', name: 'Artist One' },
          { id: 'a2', name: 'Artist Two' },
        ],
      } as any,
    ], 0);

    renderPlayerBar();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/artists/a1');
    expect(screen.getByText('Artist One')).toBeTruthy();
    expect(links[1].getAttribute('href')).toBe('/artists/a2');
    expect(screen.getByText('Artist Two')).toBeTruthy();
  });

  it('falls back to a single artist link when artistEntries is not available', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistId: 'a1', artistName: 'Artist One' } as any,
    ], 0);

    renderPlayerBar();
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/artists/a1');
    expect(screen.getByText('Artist One')).toBeTruthy();
  });

  it('renders a clickable year next to the album separated by a dot', () => {
    usePlayer.getState().playQueue([
      {
        id: 's1',
        title: 'Now Playing',
        albumName: 'Album',
        albumId: 'alb1',
        year: 2020,
      } as any,
    ], 0);

    renderPlayerBar();
    const albumLink = screen.getByRole('link', { name: 'Album' });
    const yearLink = screen.getByRole('link', { name: '2020' });
    expect(albumLink.getAttribute('href')).toBe('/albums/alb1');
    expect(yearLink.getAttribute('href')).toBe('/years/2020');
    expect(albumLink.parentElement?.textContent).toContain('·');
  });

  it('renders a clickable year when no album is present', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', year: 1999 } as any,
    ], 0);

    renderPlayerBar();
    const yearLink = screen.getByRole('link', { name: '1999' });
    expect(yearLink.getAttribute('href')).toBe('/years/1999');
  });

  it('toggles Auto DJ on click, persists the change, and updates its visual state', () => {
    renderPlayerBar();
    const djButton = screen.getByRole('button', { name: /auto dj/i });
    expect(djButton).toBeTruthy();
    expect(djButton.className).toContain('text-on-surface-variant');
    expect(djButton.className).not.toContain('text-primary');
    expect(djButton.className).not.toContain('bg-primary-container');

    fireEvent.click(djButton);
    expect(mockUpdatePreferencesMutate).toHaveBeenCalledWith({ autoDjEnabled: true });

    mockPreferences.autoDjEnabled = true;
    cleanup();
    renderPlayerBar();
    const activeDjButton = screen.getByRole('button', { name: /auto dj/i });
    expect(activeDjButton.className).toContain('text-on-primary-container');
    expect(activeDjButton.className).toContain('bg-primary-container');

    fireEvent.click(activeDjButton);
    expect(mockUpdatePreferencesMutate).toHaveBeenCalledWith({ autoDjEnabled: false });
  });

  it('opens the DJ mode menu on right click', () => {
    renderPlayerBar();
    const djButton = screen.getByRole('button', { name: /auto dj/i });

    fireEvent.contextMenu(djButton);

    expect(screen.getByRole('menuitem', { name: 'Similar' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Random' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Smart' })).toBeTruthy();
  });

  it('exposes menu-button semantics on the Auto DJ trigger (audit F27b)', () => {
    renderPlayerBar();
    const djButton = screen.getByRole('button', { name: /auto dj/i });
    expect(djButton.getAttribute('aria-haspopup')).toBe('menu');
    expect(djButton.getAttribute('aria-expanded')).toBe('false');

    fireEvent.contextMenu(djButton);
    expect(djButton.getAttribute('aria-expanded')).toBe('true');

    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'End' });
    // The mode items now sit above the "Tune Auto DJ…" action, so End lands
    // on the tune entry (menu roving is unchanged).
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Tune Auto DJ…' }));

    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Similar' }));

    fireEvent.keyDown(menu, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeFalsy();
    expect(document.activeElement).toBe(djButton);
    expect(djButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('selects a DJ mode and persists the change', () => {
    renderPlayerBar();
    const djButton = screen.getByRole('button', { name: /auto dj/i });

    fireEvent.contextMenu(djButton);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Random' }));

    expect(mockUpdatePreferencesMutate).toHaveBeenCalledWith({ autoDjMode: 'random' });
  });

  it('opens the tuning popover from the DJ menu and applies changes immediately', () => {
    renderPlayerBar();
    const djButton = screen.getByRole('button', { name: /auto dj/i });

    fireEvent.contextMenu(djButton);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Tune Auto DJ…' }));

    const dialog = screen.getByRole('dialog', { name: 'Auto DJ settings' });
    expect(dialog).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /similar/i }));
    expect(mockUpdatePreferencesMutate).toHaveBeenCalledWith({ autoDjMode: 'similar' });

    fireEvent.click(screen.getByRole('button', { name: 'Close Auto DJ settings' }));
    expect(screen.queryByRole('dialog', { name: 'Auto DJ settings' })).toBeFalsy();
  });

  it('navigates to the now-playing URL when the cover art is clicked', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist', coverArt: 'cover-1' } as any,
    ], 0);

    renderPlayerBar();
    fireEvent.click(screen.getByRole('button', { name: /open now playing/i }));
    // No queue context here, so the lone-track URL shape is used; the route
    // opens the overlay.
    expect(window.location.pathname).toBe('/now-playing/s1');
  });

  it('navigates to the contextual now-playing URL when the queue has an origin', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Track', artistName: 'Artist' } as any,
    ], 0, false, { type: 'album', id: 'alb-1' });

    renderPlayerBar();
    fireEvent.click(screen.getByRole('button', { name: /open now playing/i }));
    expect(window.location.pathname).toBe('/now-playing/album/alb-1/s1');
  });

  it('renders the album cover art when available', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist', coverArt: 'song-cover', albumCoverArt: 'album-cover' } as any,
    ], 0);

    renderPlayerBar();
    expect(screen.getByAltText('Cover art for Now Playing').getAttribute('src')).toBe('/api/cover-art/album-cover');
  });

  it('falls back to the song cover art when no album cover art exists', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist', coverArt: 'song-cover' } as any,
    ], 0);

    renderPlayerBar();
    expect(screen.getByAltText('Cover art for Now Playing').getAttribute('src')).toBe('/api/cover-art/song-cover');
  });

  it('renders the queue button when a user is provided', async () => {
    renderPlayerBar({ user: mockUser });
    // QueueModal is lazy (audit F19): the button appears once its chunk lands.
    expect(await screen.findByRole('button', { name: /queue/i })).toBeTruthy();
  });

  it('renders an explicit badge for explicit tracks', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Explicit Song', artistName: 'Artist', explicit: true } as any,
    ], 0);

    renderPlayerBar({ user: mockUser });
    expect(screen.getByText('Explicit Song')).toBeTruthy();
    expect(screen.getByLabelText('Explicit')).toBeTruthy();
  });

  it('does not render an explicit badge for clean tracks', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Clean Song', artistName: 'Artist', explicit: false } as any,
    ], 0);

    renderPlayerBar({ user: mockUser });
    expect(screen.getByText('Clean Song')).toBeTruthy();
    expect(screen.queryByLabelText('Explicit')).toBeNull();
  });

  it('blurs the title when the user prefers blurred explicit titles', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Explicit Song', artistName: 'Artist', explicit: true } as any,
    ], 0);

    renderPlayerBar({ user: { ...mockUser, blurExplicitTitles: true } });
    const title = screen.getByText('Explicit Song');
    expect((title as HTMLElement).className.includes('blur-sm')).toBe(true);
  });

  it('opens a floating queue modal and plays a queued track when double-clicked', async () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist' } as any,
      { id: 's2', title: 'Up Next', artistName: 'Artist' } as any,
    ], 0);

    renderPlayerBar({ user: mockUser });
    fireEvent.click(screen.getByRole('button', { name: /queue/i }));

    // QueueModal is lazy (audit F19): its chunk resolves a tick after open.
    expect(await screen.findByRole('dialog', { name: /queue/i })).toBeTruthy();
    fireEvent.doubleClick(await screen.findByText('Up Next'));
    expect(usePlayer.getState().currentSong?.id).toBe('s2');
  });

  it('closes the floating queue modal when the close button is clicked', async () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist' } as any,
      { id: 's2', title: 'Up Next', artistName: 'Artist' } as any,
    ], 0);

    renderPlayerBar({ user: mockUser });
    fireEvent.click(screen.getByRole('button', { name: /queue/i }));
    expect(await screen.findByRole('dialog', { name: /queue/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /close queue/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /queue/i })).toBeFalsy();
    });
  });

  it('toggles shuffle and updates its visual state', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist' } as any,
    ], 0);

    renderPlayerBar();
    const shuffleButton = screen.getByRole('button', { name: 'Shuffle' });
    expect(shuffleButton.className).not.toContain('text-primary');
    expect(shuffleButton.className).not.toContain('bg-primary-container');

    fireEvent.click(shuffleButton);
    expect(usePlayer.getState().shuffle).toBe(true);

    cleanup();
    renderPlayerBar();
    const activeShuffleButton = screen.getByRole('button', { name: 'Shuffle' });
    expect(activeShuffleButton.className).toContain('text-on-primary-container');
    expect(activeShuffleButton.className).toContain('bg-primary-container');
  });

  it('cycles repeat mode and updates its icon and visual state', () => {
    usePlayer.getState().playQueue([
      { id: 's1', title: 'Now Playing', artistName: 'Artist' } as any,
    ], 0);

    renderPlayerBar();
    const repeatButton = screen.getByRole('button', { name: /Repeat:/i });
    const repeatUse = repeatButton.querySelector('use');
    expect(repeatButton.className).not.toContain('text-primary');
    expect(repeatButton.className).not.toContain('bg-primary-container');
    expect(repeatUse?.getAttribute('href')).toBe('/mdi-sprite.svg?v=2#mdi-repeat');

    fireEvent.click(repeatButton);
    expect(usePlayer.getState().repeat).toBe('all');

    cleanup();
    renderPlayerBar();
    const allRepeatButton = screen.getByRole('button', { name: /Repeat: all/i });
    const allRepeatUse = allRepeatButton.querySelector('use');
    expect(allRepeatButton.className).toContain('text-on-primary-container');
    expect(allRepeatButton.className).toContain('bg-primary-container');
    expect(allRepeatUse?.getAttribute('href')).toBe('/mdi-sprite.svg?v=2#mdi-repeat');

    fireEvent.click(allRepeatButton);
    expect(usePlayer.getState().repeat).toBe('one');

    cleanup();
    renderPlayerBar();
    const oneRepeatButton = screen.getByRole('button', { name: /Repeat: one/i });
    const oneRepeatUse = oneRepeatButton.querySelector('use');
    expect(oneRepeatButton.className).toContain('text-on-primary-container');
    expect(oneRepeatButton.className).toContain('bg-primary-container');
    expect(oneRepeatUse?.getAttribute('href')).toBe('/mdi-sprite.svg?v=2#mdi-repeat-once');
  });
});
