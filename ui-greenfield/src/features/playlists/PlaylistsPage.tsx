import { Button } from '@/components/ui/kit/Button';
import { Card } from '@/components/ui/kit/Card';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import { formatTrackCount } from '@/features/library/domain/format';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { usePlaylists } from '@/features/playlists/api/playlistQueries';
import { usePlaylistDialogs } from './components/PlaylistDialogs';
import { PlaylistMosaic } from './components/PlaylistMosaic';
import './Playlists.css';

export function PlaylistsPage() {
  const { data: playlists = [], isPending } = usePlaylists();
  const { data: catalog } = useCatalog();
  const { openCreatePlaylist } = usePlaylistDialogs();

  const coversFor = (trackIds: readonly string[]) =>
    trackIds.map((id) => catalog?.trackMap[id]?.coverUrl).filter((u): u is string => Boolean(u));

  return (
    <div className="catalog-page" aria-busy={isPending}>
      <div className="page-header">
        <h1 className="page-title">Playlists</h1>
        <Button variant="primary" onPress={() => openCreatePlaylist()}>
          <Icon name="plus" size={18} />
          Create playlist
        </Button>
      </div>

      {isPending ? (
        <DelayedSkeleton loading variant="cards" count={4} />
      ) : playlists.length === 0 ? (
        <EmptyState
          icon="listMusic"
          title="No playlists yet"
          description="Group tracks into playlists for moods, albums in progress, or everyday listening."
          actionLabel="Create playlist"
          onAction={() => openCreatePlaylist()}
        />
      ) : (
        <ul className="playlist-grid">
          {playlists.map((playlist) => {
            const trackIds = playlist.entries.map((e) => e.trackId);
            return (
              <li key={playlist.id}>
                <Card className="playlist-card" padding="default">
                  <Link href={`/playlists/${playlist.id}`} variant="quiet" className="playlist-card__link">
                    <PlaylistMosaic covers={coversFor(trackIds)} name={playlist.name} />
                    <span className="playlist-card__body">
                      <span className="playlist-card__title" dir="auto">{playlist.name}</span>
                      <span className="playlist-card__meta">{formatTrackCount(playlist.entries.length)}</span>
                    </span>
                  </Link>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

