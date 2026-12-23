import type { ReactNode } from 'react';
import { useParams } from 'wouter';
import type { Album } from '../../../types';
import { Button } from '../../../components/ui/kit/Button.js';
import { EntityDetail } from '../../entities/EntityDetail.js';
import { ContextMenu } from '../../../components/ui/kit/ContextMenu.js';
import { PlayButton } from '../../player/PlayButton.js';
import { usePlayActions } from '../../../hooks/usePlayActions.js';
import { usePlayShuffleMenuSections } from '../../../hooks/usePlayShuffleMenuSections.js';
import { useLibraryStore } from '../../../stores/libraryStore.js';
import { useAlbumsList, useSongsList } from '../../../hooks/useLibraryLists.js';
import { TrackList } from '../../songs/components/TrackList.js';
import { AlbumList } from '../../albums/components/AlbumList.js';
import type { SongWithNames } from '../../../lib/types.js';

interface AlbumWithArtist extends Album {
  artistName?: string;
}

function YearHeaderContextMenu({
  tracks,
  children,
}: {
  tracks: SongWithNames[];
  children: ReactNode;
}) {
  const sections = usePlayShuffleMenuSections(tracks);
  return <ContextMenu sections={sections}>{children}</ContextMenu>;
}

export function Year() {
  const { year: yearParam } = useParams<{ year: string }>();
  const year = yearParam ? Number(yearParam) : NaN;
  const yearValid = !Number.isNaN(year);

  const { playSongs, shufflePlay } = usePlayActions();
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  // The year filter is client-side: the full lists are cached under the same
  // keys the Tracks/Albums pages use, so navigating between them is free.
  const songsQuery = useSongsList({ libraryId: selectedLibraryId }, yearValid);
  const albumsQuery = useAlbumsList({ libraryId: selectedLibraryId }, yearValid);
  const tracks: SongWithNames[] = (songsQuery.data?.songs ?? []).filter((s) => s.year === year);
  const albums: AlbumWithArtist[] = (albumsQuery.data?.albums ?? []).filter((a) => a.year === year);
  const isLoading = songsQuery.isLoading || albumsQuery.isLoading;
  const error = songsQuery.error ?? albumsQuery.error;

  const title = yearValid ? String(year) : undefined;
  const actions = tracks.length > 0 && (
    <>
      <PlayButton variant="default" onPlay={() => playSongs(tracks)}>
        Play all
      </PlayButton>
      <Button variant="ghost" onPress={() => shufflePlay(tracks)}>
        Shuffle
      </Button>
    </>
  );

  return (
    <EntityDetail
      isLoading={isLoading}
      error={error?.message ?? null}
      notFound={!yearValid}
      notFoundMessage="Invalid year."
      documentTitle={title}
      type="Year"
      title={title}
      actions={actions}
      className="space-y-8"
      renderHeaderContextMenu={(target) => (
        <YearHeaderContextMenu tracks={tracks}>{target}</YearHeaderContextMenu>
      )}
    >
      <div>
        <h2 className="mb-2 text-sm font-medium text-on-surface-variant">Tracks</h2>
        <TrackList
          tracks={tracks}
          empty={<p className="text-sm text-on-surface-variant">No tracks for this year.</p>}
        />
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium text-on-surface-variant">Albums</h2>
        <AlbumList
          albums={albums}
          empty={<p className="text-sm text-on-surface-variant">No albums for this year.</p>}
        />
      </div>
    </EntityDetail>
  );
}
