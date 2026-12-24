import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Avatar } from '@/components/ui/kit/Avatar';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Link } from '@/components/ui/kit/Link';
import { ListRow } from '@/components/ui/kit/ListRow';
import { SearchInput } from '@/components/ui/kit/SearchInput';
import { Tabs } from '@/components/ui/kit/Tabs';
import { formatTrackCount, normalizeSearch } from '@/features/library/domain/format';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { AlbumGrid } from '@/features/library/components/AlbumGrid';
import { SectionHeader } from '@/features/library/components/SectionHeader';
import { TrackTable } from '@/features/library/components/TrackTable';

import './Artists.css';

type SearchType = 'all' | 'tracks' | 'albums' | 'artists';
const SEARCH_TYPES: readonly SearchType[] = ['all', 'tracks', 'albums', 'artists'];

export function SearchPage() {
  const { data: catalog, isPending } = useCatalog();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const rawType = searchParams.get('type') ?? 'all';
  const type: SearchType = (SEARCH_TYPES as readonly string[]).includes(rawType) ? (rawType as SearchType) : 'all';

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

  const results = useMemo(() => {
    if (!catalog) return { tracks: [], albums: [], artists: [] };
    const needle = normalizeSearch(q.trim());
    if (!needle) {
      return { tracks: catalog.tracks.slice(0, 6), albums: catalog.albums.slice(0, 6), artists: catalog.artists.slice(0, 5) };
    }
    return {
      tracks: catalog.tracks.filter((t) => normalizeSearch(`${t.title} ${t.artistName} ${t.albumTitle}`).includes(needle)),
      albums: catalog.albums.filter((a) => normalizeSearch(`${a.title} ${a.artistName}`).includes(needle)),
      artists: catalog.artists.filter((a) => normalizeSearch(`${a.name} ${a.genre} ${a.origin}`).includes(needle)),
    };
  }, [catalog, q]);

  const totalHits = results.tracks.length + results.albums.length + results.artists.length;

  const setTab = (key: string) => {
    const next = new URLSearchParams(searchParams);
    if (key === 'all') next.delete('type'); else next.set('type', key);
    setSearchParams(next);
  };

  const artistList = (items: typeof results.artists) => (
    <ul className="artist-list" aria-label="Artists">
      {items.slice(0, 10).map((artist) => (
        <li key={artist.id} className="artist-list__item">
          <ListRow
            leading={<Avatar name={artist.name} size="md" />}
            title={<Link href={`/artists/${artist.id}`} variant="quiet">{artist.name}</Link>}
            metadata={`${artist.origin} · ${artist.genre}`}
          />
        </li>
      ))}
    </ul>
  );

  const emptyPanel = (what: string) => (
    <EmptyState
      icon="search"
      title={`No ${what} match “${q}”`}
      description="Check the spelling, remove extra words, or try an artist name."
      actionLabel="Clear search"
      onAction={() => { setDraftQ(''); setSearchParams({}); }}
    />
  );

  const allContent = (
    totalHits === 0 && q.trim() ? (
      <EmptyState
        icon="search"
        title={`No results for “${q}”`}
        description="Try searching by a track title, album name, or artist."
        actionLabel="Clear search"
        onAction={() => { setDraftQ(''); setSearchParams({}); }}
      />
    ) : (
      <div className="catalog-page">
        {q.trim() === '' ? <p className="dialog-note">Suggestions from your library — type above to narrow them down.</p> : null}
        {results.albums.length > 0 ? (
          <section className="catalog-section">
            <SectionHeader title={`Albums${q ? ` (${results.albums.length})` : ''}`} />
            <AlbumGrid albums={results.albums.slice(0, 6)} />
          </section>
        ) : null}
        {results.tracks.length > 0 ? (
          <section className="catalog-section">
            <SectionHeader title={`Tracks${q ? ` (${results.tracks.length})` : ''}`} />
            <TrackTable tracks={results.tracks.slice(0, 8)} />
          </section>
        ) : null}
        {results.artists.length > 0 ? (
          <section className="catalog-section">
            <SectionHeader title={`Artists${q ? ` (${results.artists.length})` : ''}`} />
            {artistList(results.artists)}
          </section>
        ) : null}
      </div>
    )
  );

  return (
    <div className="catalog-page" aria-busy={isPending}>
      <div className="page-header">
        <h1 className="page-title">Search</h1>
      </div>
      <SearchInput
        label="Search your library"
        value={draftQ}
        onChange={setDraftQ}
        placeholder="Search songs, albums, artists…"
        className="search-page-input"
        name="search-page-q"
      />
      <Tabs
        label="Result categories"
        selectedKey={type}
        onSelectionChange={setTab}
        tabs={[
          { id: 'all', label: q ? `All (${totalHits})` : 'All', content: allContent },
          { id: 'tracks', label: `Tracks (${results.tracks.length})`, content: results.tracks.length ? <TrackTable tracks={results.tracks} /> : emptyPanel('tracks') },
          { id: 'albums', label: `Albums (${results.albums.length})`, content: results.albums.length ? <AlbumGrid albums={results.albums} /> : emptyPanel('albums') },
          { id: 'artists', label: `Artists (${results.artists.length})`, content: results.artists.length ? artistList(results.artists) : emptyPanel('artists') },
        ]}
      />
      {isPending ? <DelayedSkeleton loading variant="rows" count={4} /> : null}
      <p className="kit-sr-only" role="status">{catalog ? `${formatTrackCount(results.tracks.length)} matching` : 'Searching'}</p>
    </div>
  );
}
