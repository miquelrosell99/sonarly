import { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import type { User } from '../../types';
import { cn } from '../../lib/cn.js';
import { Icon } from '../../components/ui/Icon.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu.js';
import { api } from '../../lib/api.js';
import { Avatar } from '../../features/entities/Avatar.js';
import { SearchBox } from './SearchBox.js';
import { BrandMark } from './BrandMark.js';
import { LibrarySelector } from '../../features/entities/LibrarySelector.js';
import { SponsorButton } from './SponsorButton.js';
import { UploadModal, UploadResultsModal, type UploadSummary } from '../edit-entity/UploadModal.js';
import { useLibraryStore } from '../../stores/libraryStore.js';
import { usePlaylists } from '../../hooks/usePlaylists.js';
import { useAlbumsList, useLibraries, useSongsList } from '../../hooks/useLibraryLists.js';
import type { FilterDefinition } from '../../features/entities/FilterPanel.js';
import type { PlayerInfo } from '../../types';

interface TopBarProps {
  user: User;
  onLogout: () => void;
  onMenuClick?: () => void;
  onUpload?: () => void;
}

// FF6: poll only when there is something to show. The dropdown indicator is
// only rendered while OTHER players exist, so the 5 s interval applies solely
// to that window; refetchIntervalInBackground additionally pauses the poll
// while the tab is hidden.
export function playersPollInterval(
  data: { players: PlayerInfo[] } | undefined,
  userId: string,
): number | false {
  return data?.players.some((player) => player.userId !== userId) ? 5000 : false;
}

export function usePlayers(userId: string) {
  return useQuery<{ players: PlayerInfo[] }, Error, PlayerInfo[]>({
    queryKey: ['players'],
    queryFn: () => api('/players'),
    select: (data) => data.players,
    refetchInterval: (query) => playersPollInterval(query.state.data, userId),
    refetchIntervalInBackground: false,
  });
}

function PlayersDropdown({ user }: { user: User }) {
  const { data: players = [] } = usePlayers(user.id);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const otherPlayers = useMemo(
    () => players.filter((player) => player.userId !== user.id),
    [players, user.id],
  );

  // Plain popover (not a menu — the rows are static player info, not
  // menuitems): outside mousedown and Escape close it.
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleMouse = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleMouse);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleMouse);
    };
  }, [open]);

  if (otherPlayers.length === 0) return null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Connected devices (${otherPlayers.length})`}
        title={`Connected devices (${otherPlayers.length})`}
        className={cn(
          'relative flex h-9 w-9 items-center justify-center rounded-full text-on-surface-variant transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12',
          open ? 'bg-surface-container-high text-on-surface' : 'hover:bg-surface-container-high hover:text-on-surface',
        )}
      >
        <Icon name="mdi-cast-audio" size={20} />
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs font-semibold text-on-primary">
          {otherPlayers.length}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Players"
          className="absolute right-0 top-full z-40 mt-2 w-64 rounded-popover bg-surface p-1 shadow-popover"
        >
          {otherPlayers.map((player) => (
            <div key={player.id} className="px-3 py-2 text-sm">
              <p className="font-medium text-on-surface">{player.clientId}</p>
              <p className="truncate text-xs text-on-surface-variant">{player.songTitle}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu({ user, onLogout, onUpload }: TopBarProps) {
  const [open, setOpen] = useState(false);
  const [, setLocation] = useLocation();

  const displayName = [user.name, user.surname].filter(Boolean).join(' ') || user.username;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className="flex items-center gap-2 rounded-full p-1 pr-3 text-left transition hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Avatar user={user} className="h-8 w-8" />
          <span className="hidden max-w-[8rem] truncate text-sm font-medium md:block">
            {displayName}
          </span>
          <Icon
            name="mdi-chevron-down"
            size={16}
            className={cn('hidden text-on-surface-variant transition-transform md:block', open && 'rotate-180')}
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={() => setLocation('/statistics')}>
          <Icon name="mdi-chart-bar" size={18} className="text-on-surface-variant" />
          Statistics
        </DropdownMenuItem>
        {onUpload && (
          <DropdownMenuItem onSelect={onUpload}>
            <Icon name="mdi-upload" size={18} className="text-on-surface-variant" />
            Upload
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => setLocation('/settings/profile')}>
          <Icon name="mdi-cog" size={18} className="text-on-surface-variant" />
          Settings
        </DropdownMenuItem>
        {user.isAdmin && (
          <DropdownMenuItem onSelect={() => setLocation('/admin')}>
            <Icon name="mdi-account-group" size={18} className="text-on-surface-variant" />
            Admin
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout}>
          <Icon name="mdi-logout" size={18} className="text-on-surface-variant" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function uniqueSortedOptions(values: (string | undefined | null)[]): FilterDefinition['options'] {
  const seen = new Set<string>();
  values.forEach((v) => {
    if (v) seen.add(v);
  });
  return Array.from(seen)
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: value }));
}

function useFilterData(location: string) {
  const albumsEnabled = location === '/albums' || location.startsWith('/albums/');
  const tracksEnabled = location === '/tracks' || location.startsWith('/tracks/');
  const artistsEnabled = location === '/artists' || location.startsWith('/artists/');
  const playlistsEnabled = location === '/playlists' || location.startsWith('/playlists/');
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);

  // F12: the filter options come from the SAME list families the pages use
  // (useLibraryLists / usePlaylists), so the TopBar and the page share one
  // cache entry and one fetch — no parallel ['albums', libId]/['songs', libId]
  // families with their own staleTime conventions.
  const albumsQuery = useAlbumsList({ libraryId: selectedLibraryId }, albumsEnabled);
  const songsQuery = useSongsList({ libraryId: selectedLibraryId }, tracksEnabled || artistsEnabled);
  const { data: playlists = [] } = usePlaylists({ enabled: playlistsEnabled });

  return {
    albums: albumsQuery.data?.albums ?? [],
    songs: songsQuery.data?.songs ?? [],
    playlists,
  };
}

function useFilterDefinitions(location: string): FilterDefinition[] {
  const { albums, songs, playlists } = useFilterData(location);

  return useMemo(() => {
    if (location === '/albums' || location.startsWith('/albums/')) {
      return [
        { key: 'yearFrom', label: 'Year from', type: 'number' },
        { key: 'yearTo', label: 'Year to', type: 'number' },
        { key: 'genre', label: 'Genre', type: 'select', options: uniqueSortedOptions(albums.map((a) => a.genre)) },
        { key: 'favorites', label: 'Favorites only', type: 'boolean' },
      ];
    }

    if (location === '/tracks' || location.startsWith('/tracks/')) {
      return [
        { key: 'artist', label: 'Artist', type: 'select', options: uniqueSortedOptions(songs.map((s) => s.artistName)) },
        { key: 'album', label: 'Album', type: 'select', options: uniqueSortedOptions(songs.map((s) => s.albumName)) },
        { key: 'genre', label: 'Genre', type: 'select', options: uniqueSortedOptions(songs.map((s) => s.genre)) },
        { key: 'favorites', label: 'Favorites only', type: 'boolean' },
        { key: 'rating', label: 'Rating', type: 'select', options: [
          { value: '0.5', label: '0.5 stars' },
          { value: '1', label: '1 star' },
          { value: '1.5', label: '1.5 stars' },
          { value: '2', label: '2 stars' },
          { value: '2.5', label: '2.5 stars' },
          { value: '3', label: '3 stars' },
          { value: '3.5', label: '3.5 stars' },
          { value: '4', label: '4 stars' },
          { value: '4.5', label: '4.5 stars' },
          { value: '5', label: '5 stars' },
        ]},
      ];
    }

    if (location === '/artists' || location.startsWith('/artists/')) {
      return [
        { key: 'genre', label: 'Genre', type: 'select', options: uniqueSortedOptions(songs.map((s) => s.genre)) },
      ];
    }

    if (location === '/playlists' || location.startsWith('/playlists/')) {
      return [
        { key: 'owner', label: 'Owner', type: 'select', options: uniqueSortedOptions(playlists.map((p) => p.ownerUsername)) },
        { key: 'visibility', label: 'Visibility', type: 'select', options: [
          { value: 'private', label: 'Private' },
          { value: 'shared', label: 'Shared' },
          { value: 'public', label: 'Public' },
          { value: 'link', label: 'Link' },
        ]},
      ];
    }

    return [];
  }, [location, albums, songs, playlists]);
}

export function TopBar({ user, onLogout, onMenuClick }: TopBarProps) {
  const [location] = useLocation();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [uploadSummary, setUploadSummary] = useState<UploadSummary | null>(null);
  const filters = useFilterDefinitions(location);
  const { data: librariesData, error: librariesError } = useLibraries();
  const libraries = librariesData?.libraries ?? [];
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  const setSelectedLibraryId = useLibraryStore((state) => state.setSelectedLibraryId);

  return (
    <header className="relative z-50 flex min-h-[64px] shrink-0 flex-wrap items-center gap-4 border-b border-outline bg-background px-4 py-2 sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto] min-[640px]:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Toggle navigation"
          title="Toggle navigation"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12"
        >
          <Icon name="mdi-menu" size={20} />
        </button>
        <Link
          href="/home"
          className="flex shrink-0 items-center gap-2 text-xl font-semibold tracking-tight text-on-surface hover:text-on-surface"
        >
          <BrandMark className="h-[28px] w-[28px] shrink-0" />
          <span className="shrink-0 font-display">Sonarly</span>
        </Link>
        <div className="ml-2 hidden w-36 shrink-0 md:block lg:w-44">
          <LibrarySelector
            libraries={librariesData?.libraries ?? []}
            selectedLibraryId={selectedLibraryId}
            onSelect={setSelectedLibraryId}
            error={librariesError?.message ?? null}
          />
        </div>
      </div>

      <div className="relative hidden w-full min-w-0 max-w-lg justify-self-center min-[640px]:block">
        <SearchBox
          filters={filters}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((v) => !v)}
        />
      </div>

      <div className="ml-auto flex shrink-0 items-center justify-end gap-2 sm:ml-0">
        <Link
          href="/search"
          aria-label="Search"
          title="Search"
          className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-[640px]:hidden [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12"
        >
          <Icon name="mdi-magnify" size={20} />
        </Link>
        <SponsorButton />
        <PlayersDropdown user={user} />
        <UserMenu
          user={user}
          onLogout={onLogout}
          onUpload={(user.isAdmin || libraries.some((l) => l.canUpload)) ? () => setUploadOpen(true) : undefined}
        />
      </div>

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        libraries={libraries}
        isAdmin={user.isAdmin}
        currentLibraryId={selectedLibraryId}
        onComplete={(summary) => {
          setUploadSummary(summary);
          setResultsOpen(true);
        }}
      />
      <UploadResultsModal
        open={resultsOpen}
        onClose={() => setResultsOpen(false)}
        summary={uploadSummary}
      />
    </header>
  );
}
