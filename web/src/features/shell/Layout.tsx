import { useLocation, useSearch } from 'wouter';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '../../types';
import { api } from '../../lib/api.js';
import { ProfileModal } from '../profile/components/ProfileModal.js';
import { CreatePlaylistModal } from '../playlists/components/CreatePlaylistModal.js';
import { NowPlaying } from '../now-playing/components/NowPlaying.js';
import { usePreferences, useSyncThemePreferences } from '../../hooks/usePreferences.js';
import { useScrollRestoration } from '../../hooks/useScrollRestoration.js';
import { usePlaylists } from '../../hooks/usePlaylists.js';
import { useCreatePlaylistModal } from '../../hooks/useCreatePlaylistModal.js';
import { usePlayer } from '../../stores/playerStore.js';
import { useDominantColor } from '../../hooks/useDominantColor.js';
import { TopBar } from './TopBar.js';
import { Sidebar } from './Sidebar.js';
import { PlayerBar } from '../../features/player/PlayerBar.js';
import { AudioController } from '../../features/player/AudioController.js';
import { NowPlayingAnnouncer } from '../../features/player/NowPlayingAnnouncer.js';

interface LayoutProps {
  user: User;
  onUserChange: (user: User) => void;
  children: React.ReactNode;
}

const routeTitles: Record<string, string> = {
  '/home': 'Home',
  '/albums': 'Albums',
  '/tracks': 'Tracks',
  '/artists': 'Artists',
  '/album-artists': 'Album Artists',
  '/genres': 'Genres',
  '/years': 'Years',
  '/composers': 'Composers',
  '/labels': 'Labels',
  '/playlists': 'Playlists',
  '/statistics': 'Statistics',
  '/organize': 'Organize',
  '/search': 'Search',
  '/now-playing': 'Now Playing',
  '/settings/profile': 'Profile',
  '/settings/appearance': 'Appearance',
  '/settings/library': 'Library',
  '/settings/playback': 'Playback',
  '/settings/sidebar': 'Sidebar',
  '/settings/about': 'About',
};

function useProfileModal(location: string, search: string, setLocation: (to: string) => void) {
  const params = new URLSearchParams(search);
  const isOpen = params.get('profile') === 'open';

  const close = () => {
    const next = new URLSearchParams(search);
    next.delete('profile');
    const query = next.toString();
    setLocation(query ? `${location}?${query}` : location);
  };

  return { isOpen, close };
}

export function Layout({ user, onUserChange, children }: LayoutProps) {
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const { isOpen, close } = useProfileModal(location, search, setLocation);
  const { isOpen: createPlaylistOpen, editingPlaylistId, close: closeCreatePlaylist } = useCreatePlaylistModal();
  const { data: preferences } = usePreferences();
  useSyncThemePreferences();
  useEffect(() => {
    const title = location.startsWith('/admin') ? 'Admin' : routeTitles[location];
    if (title) document.title = `${title} - Sonarly`;
  }, [location]);
  const { data: playlists } = usePlaylists();
  const currentSong = usePlayer((state) => state.currentSong);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
  // Desktop sidebar collapse (device-local chrome state, like the theme
  // snapshot). The same hamburger toggles the icon rail on desktop and
  // opens the drawer on mobile.
  const [sidebarRail, setSidebarRail] = useState(
    () => window.localStorage.getItem('sonarly-sidebar') === 'rail',
  );
  const toggleNavigation = useCallback(() => {
    if (window.matchMedia('(min-width: 768px)').matches) {
      setSidebarRail((prev) => {
        const next = !prev;
        try {
          window.localStorage.setItem('sonarly-sidebar', next ? 'rail' : 'full');
        } catch {
          // Storage unavailable: the collapse lasts the session.
        }
        return next;
      });
    } else {
      setMobileNavOpen(true);
    }
  }, []);

  // Scroll restoration (audit F8): remember per-route scroll offsets and
  // restore them on back/forward navigation; forward navigations start at
  // the top. The now-playing overlay swaps the URL while open (Immich-style)
  // and hands the position back through the store's one-shot suppress flag —
  // see useScrollRestoration.ts. Virtualized lists only render the window at
  // the current scroll offset, so inheriting a deep offset from the previous
  // page would show a blank region — the hook always settles the offset
  // explicitly after commit.
  const mainRef = useRef<HTMLElement | null>(null);
  const { onScroll } = useScrollRestoration(mainRef);

  // F3 + FF8: useSyncThemePreferences seeds the theme store ONCE per page
  // load from the first /me/preferences response that carries theme keys;
  // after that, the PATCH response (useUpdatePreferences' onSuccess) is the
  // only writer, so a stale refetch can never overwrite a local change. The
  // store drives the DOM classes on every change and mirrors the resolved
  // values to localStorage for the pre-hydration bootstrap. Guests never
  // mount Layout, so their localStorage snapshot is their only theme source.

  const handleLogout = async () => {
    try {
      await api('/logout', { method: 'POST' });
    } finally {
      window.location.href = '/login';
    }
  };

  const coverUrl = currentSong?.coverArt ? `/api/cover-art/${currentSong.coverArt}` : undefined;
  const dominantColor = useDominantColor(coverUrl);

  return (
    <div
      className="relative flex h-screen flex-col overflow-hidden bg-background text-on-surface"
      style={
        dominantColor
          ? ({ '--now-playing-color': dominantColor } as React.CSSProperties)
          : undefined
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-item focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-primary"
      >
        Skip to content
      </a>
      <NowPlayingAnnouncer />
      <TopBar user={user} onLogout={handleLogout} onMenuClick={toggleNavigation} />

      <div className="flex flex-1 min-h-0">
        <Sidebar
          config={preferences?.sidebarConfig}
          playlists={playlists}
          user={user}
          mobileOpen={mobileNavOpen}
          onMobileClose={closeMobileNav}
          rail={sidebarRail}
        />
        <main
          id="main-content"
          ref={mainRef}
          onScroll={onScroll}
          tabIndex={-1}
          className="relative flex-1 overflow-y-auto p-4 motion-safe:scroll-smooth focus:outline-none sm:p-6"
        >
          {children}
        </main>
      </div>

      <PlayerBar user={user} />
      <AudioController
        userId={user.id}
        replayGainMode={preferences?.replayGainMode ?? 'off'}
        replayGainPreampDb={preferences?.replayGainPreampDb ?? 0}
      />
      <NowPlaying user={user} />

      {isOpen && (
        <ProfileModal
          user={user}
          onUserChange={onUserChange}
          onClose={close}
        />
      )}

      <CreatePlaylistModal open={createPlaylistOpen} onClose={closeCreatePlaylist} editingPlaylistId={editingPlaylistId} />
    </div>
  );
}
