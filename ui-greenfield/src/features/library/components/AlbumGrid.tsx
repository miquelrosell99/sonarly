import { Button } from '@/components/ui/kit/Button';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import type { Album } from '../domain/types';
import { usePlayerStore } from '@/stores/playerStore';
import './AlbumGrid.css';

export function AlbumGrid({ albums }: { albums: readonly Album[] }) {
  const playTracks = usePlayerStore((s) => s.playTracks);
  return (
    <ul className="album-grid">
      {albums.map((album) => (
        <li key={album.id} className="album-card">
          <div className="album-card__art">
            <Link href={`/albums/${album.id}`} variant="quiet" className="album-card__cover-link">
              <img src={album.coverUrl} alt={`${album.title} by ${album.artistName}`} loading="lazy" className="album-card__img" />
            </Link>
            <Button
              variant="primary"
              size="icon"
              className="album-card__play"
              aria-label={`Play ${album.title}`}
              onPress={() => playTracks(album.tracks, 0)}
            >
              <Icon name="play" size={20} filled />
            </Button>
          </div>
          <div className="album-card__text">
            <div className="album-card__title" title={album.title} dir="auto">{album.title}</div>
            <div className="album-card__meta" dir="auto">{album.artistName} · {album.year}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

