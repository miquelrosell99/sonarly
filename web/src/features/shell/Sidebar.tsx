import { useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'wouter';
import type { Playlist, User, UserPreferences, SidebarItem } from '../../types';
import { cn } from '../../lib/cn.js';
import { Icon, type IconName } from '../../components/ui/kit/Icon.js';
import { usePreferences, useUpdatePreferences } from '../../hooks/usePreferences.js';
import { useCreatePlaylistModal } from '../../hooks/useCreatePlaylistModal.js';
import { useLibraryStore } from '../../stores/libraryStore.js';
import { useLibraries } from '../../hooks/useLibraryLists.js';
import { mergeSidebarItems } from '../../lib/sidebar.js';
import { LibrarySelector } from '../../features/entities/LibrarySelector.js';
import { SidebarPlaylistItem } from './SidebarPlaylistItem.js';

interface SidebarProps {
  config: UserPreferences['sidebarConfig'];
  playlists: Playlist[] | undefined;
  user: User;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  /** Desktop collapsed mode: slim icon rail instead of the full sidebar. */
  rail?: boolean;
}

const LIBRARY_LINKS: { id: string; href: string; label: string; icon: IconName }[] = [
  { id: 'home', href: '/home', label: 'Home', icon: 'home' },
  { id: 'albums', href: '/albums', label: 'Albums', icon: 'album' },
  { id: 'tracks', href: '/tracks', label: 'Tracks', icon: 'music' },
  { id: 'album-artists', href: '/album-artists', label: 'Album Artists', icon: 'account-music' },
  { id: 'artists', href: '/artists', label: 'Artists', icon: 'account-group' },
  { id: 'genres', href: '/genres', label: 'Genres', icon: 'tag' },
  { id: 'years', href: '/years', label: 'Years', icon: 'calendar-clock' },
  { id: 'composers', href: '/composers', label: 'Composers', icon: 'music-clef-treble' },
  { id: 'labels', href: '/labels', label: 'Labels', icon: 'tag-multiple' },
];

function isActive(location: string, href: string): boolean {
  if (location === href) return true;
  if (href !== '/' && location.startsWith(href)) return true;
  return false;
}

function SidebarNavLink({
  href,
  label,
  icon,
  active,
}: {
  href: string;
  label: string;
  icon: IconName;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'group relative flex items-center gap-3 rounded-item px-3 py-2 text-sm font-medium transition [@media(pointer:coarse)]:min-h-12',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        active
          ? 'bg-surface-container-high text-primary'
          : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
      )}
    >
      {active && (
        <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary" />
      )}
      <Icon
        name={icon}
        size={20}
        className={cn(
          'transition',
          active ? 'text-primary' : 'text-on-surface-variant group-hover:text-on-surface',
        )}
      />
      <span className="truncate">{label}</span>
    </Link>
  );
}

export function Sidebar({ config, playlists, user, mobileOpen = false, onMobileClose, rail = false }: SidebarProps) {
  const [location] = useLocation();
  const { data: preferences } = usePreferences();
  const updatePreferences = useUpdatePreferences();
  const { open: openCreatePlaylist } = useCreatePlaylistModal();
  const { data: librariesData, error: librariesError } = useLibraries();
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  const setSelectedLibraryId = useLibraryStore((state) => state.setSelectedLibraryId);
  const items = mergeSidebarItems(config);
  // Sidebar order: starred playlists first, then alphabetical (case-
  // insensitive) — the API returns creation order, which is un-scannable
  // once the list grows.
  const sortedPlaylists = useMemo(
    () =>
      playlists
        ? [...playlists].sort((a, b) => {
            if (a.starred !== b.starred) return a.starred ? -1 : 1;
            return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
          })
        : playlists,
    [playlists],
  );
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const prevLocationRef = useRef(location);

  // Close the mobile drawer after navigation
  useEffect(() => {
    if (prevLocationRef.current !== location) {
      prevLocationRef.current = location;
      onMobileClose?.();
    }
  }, [location, onMobileClose]);

  // Move focus into the drawer when it opens; close on Escape; keep Tab
  // cycling inside while open (the drawer is aria-modal — mirrors the trap
  // in ui/Modal.tsx, scoped to the drawer element).
  useEffect(() => {
    if (!mobileOpen) return;
    drawerCloseRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onMobileClose?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const drawer = drawerRef.current;
      if (!drawer) return;
      const focusable = Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !drawer.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !drawer.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [mobileOpen, onMobileClose]);

  const orderedLibraryLinks = items
    .filter(
      (item): item is SidebarItem & { type: 'link' } => item.type === 'link' && item.visible,
    )
    .map((item) => LIBRARY_LINKS.find((link) => link.id === item.id))
    .filter((link): link is (typeof LIBRARY_LINKS)[number] => link !== undefined);

  const playlistsItem = items.find((item) => item.type === 'playlists');
  // The playlists section honors the sidebar config's visibility flag; its
  // collapsed state comes from the config item when present, falling back to
  // the legacy playlistsCollapsed preference.
  const playlistsVisible = playlistsItem?.visible !== false;
  const collapsed = playlistsItem?.collapsed ?? preferences?.playlistsCollapsed ?? false;

  const toggleCollapsed = () => {
    updatePreferences.mutate({ playlistsCollapsed: !collapsed });
  };

  const body = (
    <div className="flex flex-1 flex-col overflow-hidden p-3">
      {/* The top bar owns the library selector on desktop; in the drawer
          (mobile) the sidebar still carries it. */}
      <div className="mb-2 shrink-0 border-b border-outline pb-3 md:hidden">
        <LibrarySelector
          libraries={librariesData?.libraries ?? []}
          selectedLibraryId={selectedLibraryId}
          onSelect={setSelectedLibraryId}
          error={librariesError?.message ?? null}
        />
      </div>
      <nav className="shrink-0 space-y-0.5">
        {orderedLibraryLinks.map((link) => (
          <SidebarNavLink
            key={link.id}
            href={link.href}
            label={link.label}
            icon={link.icon}
            active={isActive(location, link.href)}
          />
        ))}
      </nav>

      {playlistsVisible && (
      <div className="mt-6 flex min-h-0 flex-1 flex-col">
        <div className="mb-2 flex shrink-0 items-center justify-between px-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Collapse playlists"
              title="Collapse playlists"
              onClick={toggleCollapsed}
              className="-m-2.5 flex h-12 w-12 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Icon
                name="chevron-down"
                size={16}
                className={cn('transition-transform', collapsed && '-rotate-90')}
              />
            </button>
            <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
              Playlists
            </span>
            {playlists && playlists.length > 0 && (
              <span className="ml-1 rounded-full bg-surface-container-high px-1.5 py-0.5 text-2xs font-medium text-on-surface-variant">
                {playlists.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            <Link
              href="/playlists"
              aria-label="All playlists"
              title="All playlists"
              className={cn(
                'rounded-full aspect-square p-1.5 leading-none transition hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [@media(pointer:coarse)]:min-h-12 [@media(pointer:coarse)]:min-w-12',
                isActive(location, '/playlists')
                  ? 'text-primary'
                  : 'text-on-surface-variant hover:text-on-surface',
              )}
            >
              <Icon name="playlist-music" size={18} />
            </Link>
            <button
              type="button"
              aria-label="Create playlist"
              title="Create playlist"
              onClick={openCreatePlaylist}
              className="rounded-full aspect-square p-1.5 leading-none text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [@media(pointer:coarse)]:min-h-12 [@media(pointer:coarse)]:min-w-12"
            >
              <Icon name="playlist-plus" size={18} />
            </button>
          </div>
        </div>

        {!collapsed && (
          // Atomic scroll: this nav is the sidebar's only wheel-capture
          // region (flex-1 + min-h-0 + overscroll-contain); the section
          // header above is a shrink-0 flex sibling, so it stays pinned
          // while the list scrolls. Short lists collapse the section
          // naturally — no layout shift.
          <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">
            {sortedPlaylists?.map((playlist) => {
              const href = `/playlists/${playlist.id}`;
              const active = isActive(location, href);
              return (
                <SidebarPlaylistItem
                  key={playlist.id}
                  playlist={playlist}
                  href={href}
                  active={active}
                  isOwner={playlist.ownerId === user.id}
                />
              );
            })}
          </nav>
        )}
      </div>
      )}
    </div>
  );

  // Collapsed desktop mode: the same config-filtered sections as icon
  // buttons (Spotify-style rail). Tooltips carry the labels.
  const railBody = (
    <div className="flex flex-1 flex-col items-center gap-1 overflow-y-auto overscroll-contain px-2 py-3">
      <nav className="flex flex-col items-center gap-1">
        {orderedLibraryLinks.map((link) => {
          const active = isActive(location, link.href);
          return (
            <Link
              key={link.id}
              href={link.href}
              aria-label={link.label}
              title={link.label}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex h-12 w-12 items-center justify-center rounded-item transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                active
                  ? 'bg-surface-container-high text-primary'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
              )}
            >
              <Icon name={link.icon} size={22} />
            </Link>
          );
        })}
      </nav>
      {playlistsVisible && (
        <div className="mt-2 flex flex-col items-center gap-1 border-t border-outline pt-2">
          <Link
            href="/playlists"
            aria-label="All playlists"
            title="All playlists"
            aria-current={isActive(location, '/playlists') ? 'page' : undefined}
            className={cn(
              'flex h-12 w-12 items-center justify-center rounded-item transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              isActive(location, '/playlists')
                ? 'bg-surface-container-high text-primary'
                : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
            )}
          >
            <Icon name="playlist-music" size={22} />
          </Link>
          <button
            type="button"
            aria-label="Create playlist"
            title="Create playlist"
            onClick={openCreatePlaylist}
            className="flex h-12 w-12 items-center justify-center rounded-item text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Icon name="playlist-plus" size={22} />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        aria-label="Navigation"
        className={cn(
          // Chrome sits on the ground fleet-wide (the surface-step deviation retired — one continuous paper
          // chrome frame; the mobile drawer below keeps bg-surface as a
          // role="dialog" overlay, the app dialog register).
          'hidden shrink-0 flex-col border-r border-outline bg-background md:flex',
          rail ? 'w-[4.5rem]' : 'w-60',
        )}
      >
        {rail ? railBody : body}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-[60] md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            tabIndex={-1}
            onClick={onMobileClose}
            className="absolute inset-0 h-full w-full cursor-default bg-black/50"
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="absolute inset-y-0 left-0 flex w-64 flex-col bg-surface shadow-modal"
          >
            <div className="flex shrink-0 items-center justify-end px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
              <button
                ref={drawerCloseRef}
                type="button"
                aria-label="Close navigation"
                title="Close navigation"
                onClick={onMobileClose}
                className="flex h-12 w-12 items-center justify-center rounded-item text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            {body}
          </aside>
        </div>
      )}
    </>
  );
}
