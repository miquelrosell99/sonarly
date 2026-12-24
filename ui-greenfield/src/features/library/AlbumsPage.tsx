import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/kit/Button';
import { DataTable, type DataColumn, type SortDescriptor } from '@/components/ui/kit/DataTable';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Link } from '@/components/ui/kit/Link';
import { SearchInput } from '@/components/ui/kit/SearchInput';
import { SegmentedControl } from '@/components/ui/kit/SegmentedControl';
import { Select } from '@/components/ui/kit/Select';
import { formatCount, normalizeSearch } from '@/features/library/domain/format';
import { type Album } from '@/features/library/domain/types';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { AlbumGrid } from '@/features/library/components/AlbumGrid';

type AlbumSort = 'title' | 'artist' | 'year-desc' | 'added';

function sortAlbums(items: readonly Album[], sort: AlbumSort): Album[] {
  const copy = [...items];
  if (sort === 'artist') return copy.sort((a, b) => a.artistName.localeCompare(b.artistName) || a.title.localeCompare(b.title));
  if (sort === 'year-desc') return copy.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
  if (sort === 'added') return copy.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  return copy.sort((a, b) => a.title.localeCompare(b.title));
}

export function AlbumsPage() {
  const { data: catalog, isPending } = useCatalog();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const q = searchParams.get('q') ?? '';
  const genre = searchParams.get('genre') ?? '';
  const rawSort = searchParams.get('sort') ?? 'title';
  const sort: AlbumSort = (['title', 'artist', 'year-desc', 'added'] as const).includes(rawSort as AlbumSort) ? (rawSort as AlbumSort) : 'title';
  const rawView = searchParams.get('view') ?? 'grid';
  const view = rawView === 'table' ? 'table' : 'grid';

  const [draftQ, setDraftQ] = useState(q);
  useEffect(() => { setDraftQ(q); }, [q]);

  useEffect(() => {
    if (draftQ === q) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (draftQ.trim()) next.set('q', draftQ); else next.delete('q');
      setSearchParams(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draftQ, q, searchParams, setSearchParams]);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    setSearchParams(next);
  };

  const filtered = useMemo(() => {
    if (!catalog) return [];
    const needle = normalizeSearch(q.trim());
    return sortAlbums(catalog.albums.filter((album) => {
      const matchesQ = !needle || normalizeSearch(`${album.title} ${album.artistName}`).includes(needle);
      const matchesGenre = !genre || album.genre === genre;
      return matchesQ && matchesGenre;
    }), sort);
  }, [catalog, q, genre, sort]);

  const hasFilters = Boolean(q || genre || rawSort !== 'title');

  const sortDescriptor: SortDescriptor = {
    column: sort === 'year-desc' ? 'year' : sort === 'artist' ? 'artist' : 'title',
    direction: sort === 'year-desc' ? 'descending' : 'ascending',
  };

  const columns: DataColumn[] = [
    { id: 'title', label: 'Album', allowsSorting: true, isRowHeader: true },
    { id: 'artist', label: 'Artist', allowsSorting: true },
    { id: 'genre', label: 'Genre', className: 'track-col-optional' },
    { id: 'year', label: 'Year', allowsSorting: true, align: 'end' },
  ];

  return (
    <div className="catalog-page" aria-busy={isPending}>
      <div className="page-header">
        <div className="page-header__left">
          <h1 className="page-title">Albums</h1>
          {catalog ? <span className="page-header__count">{formatCount(filtered.length)} of {formatCount(catalog.albums.length)}</span> : null}
        </div>
        <SegmentedControl
          label="Album layout"
          value={view}
          onChange={(v) => setParam('view', v)}
          options={[
            { id: 'grid', label: 'Grid', icon: 'grid' },
            { id: 'table', label: 'Table', icon: 'list' },
          ]}
        />
      </div>

      <div className="filter-bar" role="region" aria-label="Album filters">
        <div className="filter-bar__search">
          <SearchInput label="Filter albums" placeholder="Filter by album or artist…" value={draftQ} onChange={setDraftQ} name="album-filter-q" />
        </div>
        <Select
          label="Genre"
          value={genre || 'all'}
          onChange={(v) => setParam('genre', v === 'all' ? '' : v)}
          options={[{ id: 'all', label: 'All genres' }, ...(catalog?.genres ?? []).map((g) => ({ id: g, label: g }))]}
        />
        <Select
          label="Sort by"
          value={sort}
          onChange={(v) => setParam('sort', v === 'title' ? '' : v)}
          options={[
            { id: 'title', label: 'Title' },
            { id: 'artist', label: 'Artist' },
            { id: 'year-desc', label: 'Newest release' },
            { id: 'added', label: 'Recently added' },
          ]}
        />
        {hasFilters ? (
          <Button variant="ghost" size="sm" onPress={() => setSearchParams({})}>Clear filters</Button>
        ) : null}
      </div>

      {isPending ? (
        <DelayedSkeleton loading variant={view === 'grid' ? 'cards' : 'rows'} count={8} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="disc"
          title={hasFilters ? 'No albums match these filters' : 'No albums in your library yet'}
          description={hasFilters ? 'Try a different title, artist, or genre filter.' : 'Scan your music folder to add albums to Sonarly.'}
          actionLabel={hasFilters ? 'Clear filters' : 'Go to library settings'}
          onAction={() => { if (hasFilters) { setDraftQ(''); setSearchParams({}); } else { navigate('/settings/library'); } }}
        />
      ) : view === 'grid' ? (
        <AlbumGrid albums={filtered} />
      ) : (
        <DataTable
          label="Albums"
          columns={columns}
          sortDescriptor={sortDescriptor}
          onSortChange={(s) => {
            const nextSort: AlbumSort = s.column === 'year'
              ? (s.direction === 'descending' ? 'year-desc' : 'added')
              : s.column === 'artist' ? 'artist' : 'title';
            setParam('sort', nextSort === 'title' ? '' : nextSort);
          }}
          rows={filtered.map((album) => ({
            id: album.id,
            title: <Link href={`/albums/${album.id}`} variant="quiet" className="table-primary-link">{album.title}</Link>,
            artist: <Link href={`/artists/${album.artistId}`} variant="quiet" className="table-muted-link">{album.artistName}</Link>,
            genre: album.genre,
            year: String(album.year),
          }))}
        />
      )}
    </div>
  );
}
