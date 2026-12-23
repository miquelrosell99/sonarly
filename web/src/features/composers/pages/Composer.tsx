import type { ReactNode } from 'react';
import { useParams } from 'wouter';

import { Button } from '../../../components/ui/kit/Button.js';
import { EntityDetail } from '../../entities/EntityDetail.js';
import { ContextMenu } from '../../../components/ui/kit/ContextMenu.js';
import { PlayButton } from '../../player/PlayButton.js';
import { usePlayActions } from '../../../hooks/usePlayActions.js';
import { usePlayShuffleMenuSections } from '../../../hooks/usePlayShuffleMenuSections.js';
import { useLibraryStore } from '../../../stores/libraryStore.js';
import { useSongsList } from '../../../hooks/useLibraryLists.js';
import { TrackList } from '../../songs/components/TrackList.js';
import type { SongWithNames, UnderlayParams } from '../../../lib/types.js';

function ComposerHeaderContextMenu({
  tracks,
  children,
}: {
  tracks: SongWithNames[];
  children: ReactNode;
}) {
  const sections = usePlayShuffleMenuSections(tracks);
  return <ContextMenu sections={sections}>{children}</ContextMenu>;
}

export function Composer({ underlay }: { underlay?: UnderlayParams }) {
  const { name: paramName } = useParams<{ name: string }>();
  const encodedName = underlay?.id ?? paramName;
  const composer = encodedName ? decodeURIComponent(encodedName) : '';
  const covered = underlay !== undefined && !underlay.fetchEnabled;

  const { playSongs, shufflePlay } = usePlayActions();
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  const { data, isLoading: songsLoading, error } = useSongsList(
    { libraryId: selectedLibraryId, composer: composer || undefined },
    Boolean(composer) && !covered,
  );
  const isLoading = songsLoading || covered;
  const tracks: SongWithNames[] = data?.songs ?? [];

  const actions = tracks.length > 0 && (
    <>
      <PlayButton variant="default" onPlay={() => playSongs(tracks, undefined, undefined, { type: 'composer', id: composer })}>
        Play all
      </PlayButton>
      <Button variant="ghost" onPress={() => shufflePlay(tracks, { type: 'composer', id: composer })}>
        Shuffle
      </Button>
    </>
  );

  return (
    <EntityDetail
      isLoading={isLoading}
      error={error?.message ?? null}
      notFound={!composer}
      notFoundMessage="Composer not found."
      documentTitle={composer || null}
      type="Composer"
      title={composer}
      actions={actions}
      className="space-y-8"
      renderHeaderContextMenu={(target) => (
        <ComposerHeaderContextMenu tracks={tracks}>{target}</ComposerHeaderContextMenu>
      )}
    >
      <div>
        <h2 className="mb-2 text-sm font-medium text-on-surface-variant">Tracks</h2>
        <TrackList
          tracks={tracks}
          empty={<p className="text-sm text-on-surface-variant">No tracks for this composer.</p>}
        />
      </div>
    </EntityDetail>
  );
}
