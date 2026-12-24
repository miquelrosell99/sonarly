import { useMemo, useState } from 'react';
import { Avatar } from '@/components/ui/kit/Avatar';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import { ListRow } from '@/components/ui/kit/ListRow';
import { SearchInput } from '@/components/ui/kit/SearchInput';
import { normalizeSearch } from '@/features/library/domain/format';
import { useCatalog } from '@/features/library/api/catalogQueries';
import './Artists.css';

export function ArtistsPage() {
  const { data: catalog, isPending } = useCatalog();
  const [filter, setFilter] = useState('');

  const artists = useMemo(() => {
    if (!catalog) return [];
    const needle = normalizeSearch(filter.trim());
    return catalog.artists.filter((a) => !needle || normalizeSearch(`${a.name} ${a.genre} ${a.origin}`).includes(needle));
  }, [catalog, filter]);

  return (
    <div className="catalog-page" aria-busy={isPending}>
      <div className="page-header">
        <h1 className="page-title">Artists</h1>
      </div>
      <div className="filter-bar">
        <div className="filter-bar__search">
          <SearchInput label="Filter artists" placeholder="Filter by artist, genre, or city…" value={filter} onChange={setFilter} name="artist-filter-q" />
        </div>
      </div>
      {isPending ? (
        <DelayedSkeleton loading variant="rows" count={8} />
      ) : artists.length === 0 ? (
        <EmptyState
          icon="mic"
          title="No artists match that filter"
          description={`Nothing found for “${filter}”. Try a shorter or different spelling.`}
          actionLabel="Clear filter"
          onAction={() => setFilter('')}
        />
      ) : (
        <ul className="artist-list" aria-label="Artists">
          {artists.map((artist) => {
            const count = (catalog?.albums ?? []).filter((a) => a.artistId === artist.id).length;
            return (
              <li key={artist.id} className="artist-list__item">
                <ListRow
                  leading={<Avatar name={artist.name} size="lg" />}
                  title={<Link href={`/artists/${artist.id}`} variant="quiet">{artist.name}</Link>}
                  metadata={`${artist.origin} · ${artist.genre} · ${count} ${count === 1 ? 'album' : 'albums'}`}
                  trailing={<Link href={`/artists/${artist.id}`} variant="quiet" className="artist-row-arrow" aria-label={`Open ${artist.name}`}><Icon name="chevronRight" size={18} /></Link>}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

