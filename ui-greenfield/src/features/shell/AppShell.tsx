import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '@/components/ui/kit/Avatar';
import { BottomNav, SidebarNav, type NavItem } from '@/components/ui/kit/SidebarNav';
import { Button } from '@/components/ui/kit/Button';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import { Menu } from '@/components/ui/kit/Menu';
import { Modal } from '@/components/ui/kit/Modal';
import { SearchInput } from '@/components/ui/kit/SearchInput';
import { ToggleButton } from '@/components/ui/kit/ToggleButton';
import { useLocalStorage } from '@/lib/useLocalStorage';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { usePlaylists } from '@/features/playlists/api/playlistQueries';
import { useProfile } from '@/features/settings/api/profileQueries';
import { usePlaylistDialogs } from '@/features/playlists/components/PlaylistDialogs';
import { CommandPalette } from '@/features/command-palette/CommandPalette';
import { PlayerBar } from '@/features/player/PlayerBar';
import './AppShell.css';

export function BrandLockup() {
  return (
    <Link href="/" variant="quiet" className="brand-lockup" aria-label="Sonarly home">
      <svg className="brand-mark" viewBox="0 0 100 100" width="30" height="30" aria-hidden="true">
        <path fill="currentColor" d="M88.1 28L82.9 31C74.3 16.105 56.769 8.843 40.156 13.295C23.543 17.746 11.991 32.801 11.991 50C11.991 67.199 23.543 82.254 40.156 86.705C54.259 90.484 69.025 85.821 78.425 75.213C79.563 76.917 81.298 78.186 83.332 78.721C72.47 91.338 55.145 96.932 38.607 92.501C19.371 87.346 5.995 69.915 5.995 50C5.995 30.085 19.371 12.654 38.607 7.499C57.843 2.345 78.143 10.753 88.1 28Z" />
        <circle className="brand-mark__echo" cx="85.5" cy="70.5" r="8.5" />
      </svg>
      <span className="brand-lockup__wordmark">Sonarly</span>
    </Link>
  );
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isCompact = useMediaQuery('(max-width: 599px)');
  const isMedium = useMediaQuery('(min-width: 600px) and (max-width: 839px)');

  const [sidebarCollapsed, setSidebarCollapsed] = useLocalStorage('sonarly-sidebar-rail:v1', false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [topQuery, setTopQuery] = useState('');

  const { data: playlists = [] } = usePlaylists();
  const { data: profile } = useProfile();
  const { openCreatePlaylist } = usePlaylistDialogs();

  useEffect(() => {
    setDrawerOpen(false);
    if (location.pathname === '/search') {
      setTopQuery(searchParams.get('q') ?? '');
    }
  }, [location.pathname, location.search, searchParams]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const path = location.pathname;
  const isFavoritesView = path === '/tracks' && searchParams.get('favorites') === '1';

  const homeItem: NavItem = { id: 'home', label: 'Home', href: '/', icon: 'home', active: path === '/' };
  const navItems: NavItem[] = [
    homeItem,
    { id: 'albums', label: 'Albums', href: '/albums', icon: 'disc', active: path.startsWith('/albums') },
    { id: 'tracks', label: 'Tracks', href: '/tracks', icon: 'music', active: path === '/tracks' && !isFavoritesView },
    { id: 'artists', label: 'Artists', href: '/artists', icon: 'mic', active: path.startsWith('/artists') },
    { id: 'favorites', label: 'Favorites', href: '/tracks?favorites=1', icon: 'heart', active: isFavoritesView },
    { id: 'settings', label: 'Settings', href: '/settings/appearance', icon: 'settings', active: path.startsWith('/settings') },
  ];

  const bottomItems: NavItem[] = [
    homeItem,
    { id: 'albums-b', label: 'Albums', href: '/albums', icon: 'disc', active: path.startsWith('/albums') },
    { id: 'playlists-b', label: 'Playlists', href: '/playlists', icon: 'listMusic', active: path.startsWith('/playlists') },
    { id: 'tracks-b', label: 'Tracks', href: '/tracks', icon: 'music', active: path === '/tracks' },
    { id: 'artists-b', label: 'Artists', href: '/artists', icon: 'mic', active: path.startsWith('/artists') },
  ];

  const playlistSection = {
    id: 'playlists',
    label: 'Playlists',
    items: playlists.map((p) => ({
      id: p.id, label: p.name, href: `/playlists/${p.id}`, icon: 'listMusic' as const, active: path === `/playlists/${p.id}`,
    })),
    onCreate: () => openCreatePlaylist(),
    createLabel: 'Create playlist',
  };

  const showPersistentSidebar = !isCompact;
  const sidebarCollapsedNow = isMedium ? true : sidebarCollapsed;
  const onDockToggle = () => {
    if (isMedium) setDrawerOpen(true);
    else setSidebarCollapsed((c) => !c);
  };

  return (
    <div className="shell">
      <a href="#main-content" className="skip-link">Skip to main content</a>

      <header className="shell__topbar">
        <div className="shell__topbar-left">
          <span className="shell__dock-toggle">
            <ToggleButton
              variant="outline"
              size="icon"
              isSelected={!sidebarCollapsedNow}
              aria-label={isMedium ? 'Open navigation panel' : sidebarCollapsedNow ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
              onChange={onDockToggle}
            >
              <Icon name="panelLeft" size={18} />
            </ToggleButton>
          </span>
          <BrandLockup />
        </div>

        <div className="shell__topbar-search">
          <SearchInput
            label="Search your music library"
            value={topQuery}
            onChange={setTopQuery}
            placeholder="Search library…"
            shortcutHint="Ctrl K"
            name="topbar-search"
            onSubmit={() => {
              const q = topQuery.trim();
              if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
            }}
          />
        </div>

        <div className="shell__topbar-right">
          {path !== '/playlists' ? (
            <Menu
              label="Quick create"
              placement="bottom end"
              trigger={(
                <Button variant="ghost" size="icon" className="shell__quick-create" aria-label="Quick create menu">
                  <Icon name="plus" size={20} />
                </Button>
              )}
              items={[
                { id: 'create-playlist', label: 'New playlist', icon: 'plus', onAction: () => openCreatePlaylist() },
              ]}
            />
          ) : null}
          <Link href="/settings/appearance" variant="quiet" className="shell__topbar-settings" aria-label="Settings">
            <Icon name="settings" size={20} />
          </Link>
          <Link href="/settings/account" variant="quiet" className="shell__avatar-link" aria-label="Account settings">
            <Avatar name={profile?.name ?? 'Account'} size="md" />
          </Link>
        </div>
      </header>

      <div className={`shell__body${showPersistentSidebar ? ' shell__body--with-nav' : ''}`}>
        {showPersistentSidebar ? (
          <aside className={`shell__sidebar${sidebarCollapsedNow ? ' shell__sidebar--rail' : ''}`}>
            <div className="shell__sidebar-scroll">
              <SidebarNav label="Primary" items={navItems} sections={[playlistSection]} collapsed={sidebarCollapsedNow} />
            </div>
            <div className="shell__sidebar-footer">
              <Link href="/settings/account" variant="quiet" className="shell__profile-link" aria-label={profile?.name ? `${profile.name} profile` : 'Account profile'}>
                <Avatar name={profile?.name ?? 'Account'} size="sm" />
                {!sidebarCollapsedNow ? <span className="shell__profile-name">{profile?.name ?? 'Account'}</span> : null}
              </Link>
            </div>
          </aside>
        ) : null}

        <main id="main-content" tabIndex={-1} className="shell__main">
          <Outlet />
        </main>
      </div>

      <PlayerBar />

      {isCompact ? <BottomNav label="Primary navigation" items={bottomItems} /> : null}

      <Modal isOpen={drawerOpen} onOpenChange={setDrawerOpen} title="Library navigation">
        <SidebarNav label="All navigation" items={navItems} sections={[playlistSection]} />
      </Modal>

      <CommandPalette isOpen={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
