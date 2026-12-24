import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/kit/Button';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import { Menu } from '@/components/ui/kit/Menu';
import { formatDurationLong, formatTrackCount } from '@/features/library/domain/format';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { usePlayerStore } from '@/stores/playerStore';
import { usePlaylistDialogs } from '@/features/playlists/components/PlaylistDialogs';
import { TrackTable } from '@/features/library/components/TrackTable';

export function AlbumDetailPage() {
  const { albumId } = useParams<{ albumId: string }>();
  const { data: catalog, isPending } = useCatalog();
  const navigate = useNavigate();
  const playTracks = usePlayerStore((s) => s.playTracks);
  const { openAddToPlaylist } = usePlaylistDialogs();

  if (isPending) {
    return <div className="catalog-page" aria-busy="true"><DelayedSkeleton loading variant="detail" count={6} /></div>;
  }

  const album = catalog?.albumMap[albumId ?? ''];
  if (!catalog || !album) {
    return (
      <div className="catalog-page">
        <EmptyState
          icon="disc"
          title="Album not found"
          description="This album may have been moved or is no longer indexed on disk."
          actionLabel="Browse all albums"
          onAction={() => navigate('/albums')}
        />
      </div>
    );
  }

  const tracks = [...album.tracks];
  const shufflePlay = () => {
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTracks(shuffled, 0);
  };

  return (
    <div className="catalog-page">
      <nav aria-label="Breadcrumb" className="detail-back">
        <Link href="/albums" variant="quiet" className="back-link">
          <Icon name="arrowLeft" size={16} />
          <span>Albums</span>
        </Link>
      </nav>

      <header className="detail-hero">
        <img src={album.coverUrl} alt={`${album.title} cover art`} className="detail-hero__cover" />
        <div className="detail-hero__body">
          <h1 className="detail-hero__title">{album.title}</h1>
          <div className="detail-hero__artist">
            <Link href={`/artists/${album.artistId}`}>{album.artistName}</Link>
          </div>
          <p className="detail-hero__meta">{album.year} · {album.genre} · {formatTrackCount(album.tracks.length)} · {formatDurationLong(album.durationSec)}</p>
          <div className="detail-actions">
            <Button variant="primary" size="lg" onPress={() => playTracks(tracks, 0)}>
              <Icon name="play" size={18} filled />
              Play album
            </Button>
            <Button variant="outline" onPress={shufflePlay}>
              <Icon name="shuffle" size={18} />
              Shuffle
            </Button>
            <Button variant="ghost" onPress={() => usePlayerStore.getState().addToQueue(tracks)}>
              Add to queue
            </Button>
            <Menu
              label="Album actions"
              trigger={<Button variant="ghost" size="icon" aria-label="More album options"><Icon name="more" size={20} /></Button>}
              items={[
                { id: 'play-next', label: 'Play next in queue', icon: 'listEnd', onAction: () => usePlayerStore.getState().playNext(tracks) },
                { id: 'playlist', label: 'Add to playlist', icon: 'listMusic', onAction: () => openAddToPlaylist(tracks) },
              ]}
            />
          </div>
        </div>
      </header>

      <section className="catalog-section" aria-label="Album tracks">
        <TrackTable tracks={tracks} numbered showAlbum={false} contextTracks={tracks} />
      </section>
    </div>
  );
}
