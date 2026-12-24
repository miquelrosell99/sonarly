import { useNavigate, useParams } from 'react-router-dom';
import { Avatar } from '@/components/ui/kit/Avatar';
import { Button } from '@/components/ui/kit/Button';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { usePlayerStore } from '@/stores/playerStore';
import { AlbumGrid } from './components/AlbumGrid';
import { SectionHeader } from './components/SectionHeader';
import { TrackTable } from './components/TrackTable';
import './Artists.css';

export function ArtistDetailPage() {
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
