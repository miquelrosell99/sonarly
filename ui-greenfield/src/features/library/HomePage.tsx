import { Link } from '@/components/ui/kit/Link';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { AlbumGrid } from '@/features/library/components/AlbumGrid';
import { TrackTable } from '@/features/library/components/TrackTable';

export function HomePage() {
  const { data: catalog, isPending, isError, refetch, isFetching } = useCatalog();

  if (isPending) {
    return (
      <div className="catalog-page" aria-busy="true">
        <h1 className="page-title">Home</h1>
        <DelayedSkeleton loading variant="cards" count={6} />
      </div>
    );
  }

  if (isError || !catalog) {
    return <EmptyState icon="alertCircle" title="Couldn't load your library" description="The catalog data did not finish loading. Check the server and retry." actionLabel="Retry" onAction={() => void refetch()} />;
  }

  const featured = catalog.albums.filter((a) => ['velvet-circuit', 'amber-hours', 'fjord-light', 'neon-atlas', 'sal-de-mar', 'nocturnes-for-rooms'].includes(a.id));
  const featuredList = featured.length > 0 ? featured : catalog.albums.slice(0, 6);
  const recent = [...catalog.albums].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 6);
  const topTracks = catalog.tracks.filter((t) => ['velvet-circuit-t1', 'sal-de-mar-t1', 'amber-hours-t2', 'neon-atlas-t1', 'nocturnes-for-rooms-t1', 'puerto-sur-t3', 'orchard-ghosts-t1', 'low-orbit-t1'].includes(t.id));
  const topList = topTracks.length > 0 ? topTracks : catalog.tracks.slice(0, 8);

  return (
    <div className="catalog-page" aria-busy={isFetching}>
      <div className="page-header">
        <h1 className="page-title">Home</h1>
      </div>

      <section className="catalog-section" aria-labelledby="home-featured">
        <div className="catalog-section-header">
          <h2 id="home-featured" className="catalog-section-header__title">Featured albums</h2>
          <Link href="/albums">Browse all albums</Link>
        </div>
        <AlbumGrid albums={featuredList} />
      </section>

      <section className="catalog-section" aria-labelledby="home-recent">
        <h2 className="catalog-section-header__title catalog-subheading">Recently added</h2>
        <AlbumGrid albums={recent} />
      </section>

      <section className="catalog-section" aria-labelledby="home-tracks">
        <div className="catalog-section-header">
          <h2 id="home-tracks" className="catalog-section-header__title">Most played tracks</h2>
          <Link href="/tracks">All tracks</Link>
        </div>
        <TrackTable tracks={topList} showAlbum={false} />
      </section>
    </div>
  );
}
