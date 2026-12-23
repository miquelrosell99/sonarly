import { Link } from 'wouter';
import type { Song } from '../../../types';
import { formatDuration } from '../../../lib/format.js';
import type { SongWithNames } from '../../../lib/types.js';
import { TrackCover } from '../../entities/TrackCover.js';
import { CollectionGrid } from '../../../components/ui/kit/CollectionGrid.js';

type Track = SongWithNames | Song;

interface TrackListProps {
  tracks: Track[];
  showArtist?: boolean;
  showAlbum?: boolean;
  showDuration?: boolean;
  onItemClick?: (track: Track) => void;
  empty?: React.ReactNode;
}

export function TrackList({
  tracks,
  showArtist = true,
  showAlbum = false,
  showDuration = true,
  onItemClick,
  empty,
}: TrackListProps) {
  if (tracks.length === 0) {
    return empty ? <>{empty}</> : null;
  }

  return (
    <CollectionGrid
      items={tracks}
      getId={(track) => track.id}
      ariaLabel="Tracks"
      columns={() => 1}
      className="divide-y divide-outline"
      itemClassName="outline-none focus-visible:ring-2 focus-visible:ring-primary"
      renderItem={(track) => {
        const artistName = 'artistName' in track ? track.artistName : undefined;
        const albumName = 'albumName' in track ? track.albumName : undefined;
        const details: string[] = [];
        if (showArtist && artistName) details.push(artistName);
        if (showAlbum && albumName) details.push(albumName);

        const content = (
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <TrackCover coverArt={track.coverArt} albumCoverArt={track.albumCoverArt} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{track.title}</span>
              {(details.length > 0 || (showDuration && track.duration)) && (
                <span className="truncate text-on-surface-variant">
                  {details.join(' • ')}
                  {showDuration && track.duration !== undefined && (
                    <>
                      {details.length > 0 && ' • '}
                      <span className="font-mono tabular-nums">{formatDuration(track.duration)}</span>
                    </>
                  )}
                </span>
              )}
            </span>
          </span>
        );

        return onItemClick ? (
          <button
            type="button"
            onClick={() => onItemClick(track)}
            className="flex min-h-14 w-full items-center justify-between rounded-item px-2 py-2 text-left text-sm hover:bg-surface-container-high"
          >
            {content}
          </button>
        ) : (
          <Link
            href={`/tracks/${track.id}`}
            className="flex min-h-14 items-center justify-between rounded-item px-2 py-2 text-sm hover:bg-surface-container-high"
          >
            {content}
          </Link>
        );
      }}
    />
  );
}
