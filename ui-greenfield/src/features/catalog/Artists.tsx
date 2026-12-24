import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Avatar, Button, DelayedSkeleton, EmptyState, Icon, Link, ListRow, SearchInput } from '@/components/ui/kit';
import { normalizeSearch } from '@/domain/library';
import { useCatalog } from '@/api/libraryQueries';
import { usePlayerStore } from '@/stores/playerStore';
import { AlbumGrid, SectionHeader, TrackTable } from '@/components/library/CollectionViews';
import './CatalogViews.css';
import './Artists.css';

export function ArtistsView() {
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
            const count = catalog!.albums.filter((a) => a.artistId === artist.id).length;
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

export function ArtistDetailView() {
  const { artistId } = useParams<{ artistId: string }>();
  const { data: catalog, isPending } = useCatalog();
  const navigate = useNavigate();
  const playTracks = usePlayerStore((s) => s.playTracks);

  if (isPending) return <div className="catalog-page" aria-busy="true"><DelayedSkeleton loading variant="detail" count={4} /></div>;

  const artist = catalog?.artistMap[artistId ?? ''];
  if (!catalog || !artist) {
    return (
      <div className="catalog-page">
        <EmptyState icon="mic" title="Artist not found" description="This artist is no longer in your catalog." actionLabel="All artists" onAction={() => navigate('/artists')} />
      </div>
    );
  }

  const artistAlbums = catalog.albums.filter((a) => a.artistId === artist.id);
  const artistTracks = artistAlbums.flatMap((a) => a.tracks);

  return (
    <div className="catalog-page">
      <nav aria-label="Breadcrumb" className="detail-back">
        <Link href="/artists" variant="quiet" className="back-link">
          <Icon name="arrowLeft" size={16} />
          <span>Artists</span>
        </Link>
      </nav>

      <header className="detail-hero detail-hero--artist">
        <Avatar name={artist.name} size="lg" className="artist-hero-avatar" />
        <div className="detail-hero__body">
          <h1 className="detail-hero__title" dir="auto">{artist.name}</h1>
          <p className="detail-hero__meta">{artist.origin} · {artist.genre} · {artistAlbums.length} {artistAlbums.length === 1 ? 'album' : 'albums'}</p>
          <div className="detail-actions">
            <Button variant="primary" size="lg" isDisabled={artistTracks.length === 0} onPress={() => playTracks(artistTracks, 0)}>
              <Icon name="play" size={18} filled />
              Play artist
            </Button>
            <Button variant="outline" isDisabled={artistTracks.length === 0} onPress={() => {
              const shuffled = [...artistTracks].sort(() => Math.random() - 0.5);
              playTracks(shuffled, 0);
            }}>
              <Icon name="shuffle" size={18} />
              Shuffle
            </Button>
          </div>
        </div>
      </header>

      <section className="catalog-section" aria-labelledby="artist-albums">
        <SectionHeader title="Albums" />
        <AlbumGrid albums={artistAlbums} />
      </section>

      <section className="catalog-section" aria-labelledby="artist-top">
        <SectionHeader title="Songs by this artist" />
        <TrackTable tracks={artistTracks.slice(0, 10)} contextTracks={artistTracks} showAlbum />
      </section>
    </div>
  );
}
