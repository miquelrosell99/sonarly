import { Link } from 'wouter';
import type { Album } from '../../../types';
import { CollectionGrid } from '../../../components/ui/kit/CollectionGrid.js';

interface AlbumWithArtist extends Album {
  artistName?: string;
}

interface AlbumListProps {
  albums: AlbumWithArtist[];
  showYear?: boolean;
  showArtist?: boolean;
  empty?: React.ReactNode;
}

export function AlbumList({
  albums,
  showYear = true,
  showArtist = true,
  empty,
}: AlbumListProps) {
  if (albums.length === 0) {
    return empty ? <>{empty}</> : null;
  }

  return (
    <CollectionGrid
      items={albums}
      getId={(album) => album.id}
      ariaLabel="Albums"
      columns={() => 1}
      className="divide-y divide-outline"
      itemClassName="outline-none focus-visible:ring-2 focus-visible:ring-primary"
      renderItem={(album) => (
        <Link
          href={`/albums/${album.id}`}
          className="flex min-h-12 items-center justify-between rounded-item px-2 py-2 text-sm hover:bg-surface-container-high"
        >
          <span>{album.name}</span>
          <span className="text-on-surface-variant">
            {showArtist && (album.artistName ?? '-')}
            {showYear && album.year !== undefined && album.year !== null && (
              <>
                {' • '}
                <span className="font-mono tabular-nums">{album.year}</span>
              </>
            )}
          </span>
        </Link>
      )}
    />
  );
}
