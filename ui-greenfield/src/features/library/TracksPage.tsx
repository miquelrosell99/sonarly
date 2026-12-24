import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/kit/Button';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { Icon } from '@/components/ui/kit/Icon';
import { Pagination } from '@/components/ui/kit/Pagination';
import { SearchInput } from '@/components/ui/kit/SearchInput';
import { Select } from '@/components/ui/kit/Select';
import { type SortDescriptor } from '@/components/ui/kit/DataTable';
import { formatCount, normalizeSearch } from '@/features/library/domain/format';
import { useCatalog, useFavorites } from '@/features/library/api/catalogQueries';
import { usePlaylistDialogs } from '@/features/playlists/components/PlaylistDialogs';
import { usePlayerStore } from '@/stores/playerStore';
import { TrackTable } from '@/features/library/components/TrackTable';

const PAGE_SIZE = 40;
type SortKey = 'title' | 'artist' | 'album' | 'duration';
const SORT_KEYS: readonly SortKey[] = ['title', 'artist', 'album', 'duration'];

function parseSort(raw: string | null): { column: SortKey; direction: 'asc' | 'desc' } {
  const match = /^(title|artist|album|duration)(?:-(asc|desc))?$/.exec(raw ?? '');
  if (!match) return { column: 'title', direction: 'asc' };
  return { column: match[1] as SortKey, direction: match[2] === 'desc' ? 'desc' : 'asc' };
}

export function TracksPage() {
  const { data: catalog, isPending } = useCatalog();
  const { favorites } = useFavorites();
  const [searchParams, setSearchParams] = useSearchParams();
  const { openAddToPlaylist } = usePlaylistDialogs();
  const playTracks = usePlayerStore((s) => s.playTracks);

  const q = searchParams.get('q') ?? '';
  const genre = searchParams.get('genre') ?? '';
  const onlyFavorites = searchParams.get('favorites') === '1';
  const { column, direction } = parseSort(searchParams.get('sort'));

  const rawPage = Number(searchParams.get('page') ?? '1');
  const requestedPage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const [draftQ, setDraftQ] = useState(q);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  useEffect(() => { setDraftQ(q); }, [q]);

  useEffect(() => {
    if (draftQ === q) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (draftQ.trim()) next.set('q', draftQ); else next.delete('q');
      next.delete('page');
      setSearchParams(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draftQ, q, searchParams, setSearchParams]);

  const updateParams = (mutate: (next: URLSearchParams) => void, replace = false) => {
    const next = new URLSearchParams(searchParams);
    mutate(next);
    setSearchParams(next, { replace });
  };

  const filtered = useMemo(() => {
    if (!catalog) return [];
    const needle = normalizeSearch(q.trim());
    const favSet = new Set(favorites);
    const list = catalog.tracks.filter((t) => {
      if (onlyFavorites && !favSet.has(t.id)) return false;
      if (genre && t.genre !== genre) return false;
      if (needle && !normalizeSearch(`${t.title} ${t.artistName} ${t.albumTitle}`).includes(needle)) return false;
      return true;
    });
    const sorted = [...list].sort((a, b) => {
      const av = column === 'duration' ? a.durationSec : a[column === 'title' ? 'title' : column === 'artist' ? 'artistName' : 'albumTitle'];
      const bv = column === 'duration' ? b.durationSec : b[column === 'title' ? 'title' : column === 'artist' ? 'artistName' : 'albumTitle'];
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv));
      return direction === 'desc' ? -cmp : cmp;
    });
    return sorted;
  }, [catalog, q, genre, onlyFavorites, favorites, column, direction]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const pageTracks = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setSelectedIds([]);
  }, [q, genre, onlyFavorites]);

  const sortDescriptor: SortDescriptor = { column, direction: direction === 'desc' ? 'descending' : 'ascending' };
  const selectedTracks = (catalog?.tracks ?? []).filter((t) => selectedIds.includes(t.id));

  const hasFilters = Boolean(q || genre || onlyFavorites);

  return (
    <div className="catalog-page" aria-busy={isPending}>
      <div className="page-header">
        <div className="page-header__left">
          <h1 className="page-title">{onlyFavorites ? 'Favorites' : 'Tracks'}</h1>
          {catalog ? <span className="page-header__count">{formatCount(filtered.length)} tracks</span> : null}
        </div>
      </div>

      <div className="filter-bar" role="region" aria-label="Track filters">
        <div className="filter-bar__search">
          <SearchInput label="Filter tracks" placeholder="Filter title, artist, or album…" value={draftQ} onChange={setDraftQ} name="track-filter-q" />
        </div>
        <Select
          label="Genre"
          value={genre || 'all'}
          onChange={(v) => updateParams((next) => { if (v === 'all') next.delete('genre'); else next.set('genre', v); next.delete('page'); })}
          options={[{ id: 'all', label: 'All genres' }, ...(catalog?.genres ?? []).map((g) => ({ id: g, label: g }))]}
        />
        {hasFilters ? (
          <Button variant="ghost" size="sm" onPress={() => { setDraftQ(''); setSearchParams({}); }}>Clear filters</Button>
        ) : null}
      </div>

      {selectedIds.length > 0 ? (
        <div className="selection-bar" role="region" aria-label="Track selection">
          <span className="selection-bar__count">{formatCount(selectedIds.length)} selected</span>
          <div className="selection-bar__actions">
            <Button variant="primary" size="sm" onPress={() => playTracks(selectedTracks, 0)}>
              <Icon name="play" size={14} filled />
              Play selected
            </Button>
            <Button variant="outline" size="sm" onPress={() => openAddToPlaylist(selectedTracks)}>Add to playlist</Button>
            <Button variant="ghost" size="sm" onPress={() => setSelectedIds([])}>Clear selection</Button>
          </div>
        </div>
      ) : null}

      {isPending ? (
        <DelayedSkeleton loading variant="rows" count={10} />
      ) : (
        <>
          <TrackTable
            tracks={pageTracks}
            contextTracks={filtered}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            sortDescriptor={sortDescriptor}
            onSortChange={(s) => {
              const col = (SORT_KEYS.includes(String(s.column) as SortKey) ? String(s.column) : 'title') as SortKey;
              const dir = s.direction === 'descending' ? 'desc' : 'asc';
              updateParams((next) => {
                if (col === 'title' && dir === 'asc') next.delete('sort'); else next.set('sort', `${col}-${dir}`);
                next.delete('page');
              });
            }}
            emptyTitle={onlyFavorites && !q ? 'No favorite tracks yet' : hasFilters ? `No tracks match your filters` : 'No tracks yet'}
            emptyDescription={onlyFavorites && !q ? 'Tap the heart on any track to collect it here.' : 'Try clearing the search or genre filter.'}
            emptyActionLabel={hasFilters ? 'Clear filters' : undefined}
            onEmptyAction={hasFilters ? () => { setDraftQ(''); setSearchParams({}); } : undefined}
          />
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            onPageChange={(nextPage) => updateParams((next) => { if (nextPage <= 1) next.delete('page'); else next.set('page', String(nextPage)); })}
          />
        </>
      )}
    </div>
  );
}
